import asyncio
import json
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from backend.app import CRM_KEY, SUPPORT_KEY, create_app, signature

CRM = {"Authorization": f"Bearer {CRM_KEY}"}
SUPPORT = {"Authorization": f"Bearer {SUPPORT_KEY}"}


def create(client, contact):
    response = client.post("/api/crm/v1/contacts", json=contact, headers=CRM)
    assert response.status_code == 201, response.text
    return response.json()


def send(client, payload, timestamp=None):
    body = json.dumps(payload).encode()
    timestamp = timestamp or str(int(time.time()))
    return client.post("/webhooks/crm", content=body, headers={"Content-Type": "application/json", "X-Webhook-Timestamp": timestamp, "X-Webhook-Signature": signature(body, timestamp)})


def test_real_connection_signed_flow_and_replay(live, contact):
    client, app = live
    result = client.post("/api/connections/test").json()
    assert result["crm"]["ok"] and result["support"]["ok"]
    created = create(client, contact)
    event_id = created["event_id"]
    assert client.post(f"/api/events/{event_id}/replay").json()["status"] == "delivered"
    customers = client.get("/api/support/v1/customers", headers=SUPPORT).json()
    assert len(customers) == 1
    assert customers[0]["name"] == "Maya Chen"
    assert customers[0]["external_id"] == created["contact"]["id"]
    assert client.post(f"/api/events/{event_id}/replay").json()["status"] == "delivered"
    assert len(client.get("/api/support/v1/customers", headers=SUPPORT).json()) == 1
    details = client.get(f"/api/events/{event_id}").json()
    assert [a["status_code"] for a in details["attempt_log"]] == [200, 200]
    with app.state.db() as c:
        assert c.execute("SELECT COUNT(*) FROM inbox").fetchone()[0] == 1
        assert c.execute("SELECT COUNT(*) FROM idempotency").fetchone()[0] == 1


def test_signature_tamper_and_stale_timestamp_rejected(live, contact):
    client, _ = live
    assert client.post("/webhooks/crm", json={}).status_code == 401
    payload = {"id": str(uuid.uuid4()), "type": "contact.upserted", "data": {**contact, "id": str(uuid.uuid4()), "version": 1}}
    assert send(client, payload, str(int(time.time()) - 301)).status_code == 401
    body = json.dumps(payload).encode()
    timestamp = str(int(time.time()))
    assert client.post("/webhooks/crm", content=body + b" ", headers={"X-Webhook-Timestamp": timestamp, "X-Webhook-Signature": signature(body, timestamp)}).status_code == 401
    assert client.get("/api/state").json()["customers"] == []


def test_invalid_payload_dead_letter_and_recovery(live, contact):
    client, _ = live
    assert client.put("/api/lab/failure", json={"scenario": "invalid_payload"}).status_code == 200
    created = create(client, contact)
    result = client.post(f"/api/events/{created['event_id']}/replay").json()
    assert result["status"] == "failed" and result["status_code"] == 422
    assert client.get("/api/state").json()["customers"] == []
    client.put("/api/lab/failure", json={"scenario": "none"})
    corrected = client.post("/api/sync").json()
    assert corrected["queued"] == 1
    assert client.post(f"/api/events/{corrected['event_ids'][0]}/replay").json()["status"] == "delivered"
    assert client.get(f"/api/events/{created['event_id']}").json()["status"] == "failed"


def test_expired_credentials_then_manual_recovery(live, contact):
    client, _ = live
    client.put("/api/lab/failure", json={"scenario": "expired_credentials"})
    assert not client.post("/api/connections/test").json()["support"]["ok"]
    event_id = create(client, contact)["event_id"]
    result = client.post(f"/api/events/{event_id}/replay").json()
    assert result["status"] == "failed" and result["status_code"] == 401
    client.put("/api/lab/failure", json={"scenario": "none"})
    assert client.post(f"/api/events/{event_id}/replay").json()["status"] == "delivered"


def test_retry_backoff_exhaustion_and_restore(live, contact):
    client, _ = live
    client.put("/api/lab/failure", json={"scenario": "unavailable_service"})
    event_id = create(client, contact)["event_id"]
    for number in range(1, 5):
        before = time.time()
        result = client.post(f"/api/events/{event_id}/replay").json()
        assert result["status"] == ("retrying" if number < 4 else "failed")
        assert result["status_code"] == 503
        event = client.get(f"/api/events/{event_id}").json()
        assert event["attempts"] == number
        assert event["next_attempt"] >= before + 2 ** number
    client.put("/api/lab/failure", json={"scenario": "none"})
    assert client.post(f"/api/events/{event_id}/replay").json()["status"] == "delivered"


def test_out_of_order_updates_never_overwrite_newer_source(live, contact):
    client, _ = live
    first = create(client, contact)
    second = client.put(f"/api/crm/v1/contacts/{first['contact']['id']}", json={**contact, "plan": "enterprise"}, headers=CRM).json()
    client.post(f"/api/events/{second['event_id']}/replay")
    client.post(f"/api/events/{first['event_id']}/replay")
    customer = client.get("/api/support/v1/customers", headers=SUPPORT).json()[0]
    assert customer["tier"] == "enterprise" and customer["source_version"] == 2


def test_changed_mapping_resync_and_immutable_retry(live, contact):
    client, _ = live
    first = create(client, contact)
    client.post(f"/api/events/{first['event_id']}/replay")
    assert client.put("/api/mapping", json={"name": "company", "email": "email", "organization": "company", "tier": "plan"}).status_code == 200
    event_id = client.post("/api/sync").json()["event_ids"][0]
    client.post(f"/api/events/{event_id}/replay")
    assert client.get("/api/support/v1/customers", headers=SUPPORT).json()[0]["name"] == "Example Customer"
    # An unseen old event with the old mapping must not roll back the destination.
    old = client.get(f"/api/events/{first['event_id']}").json()["payload"]
    old["id"] = str(uuid.uuid4())
    assert send(client, old).status_code == 200
    assert client.get("/api/support/v1/customers", headers=SUPPORT).json()[0]["name"] == "Example Customer"


def test_concurrent_duplicate_delivery_and_crash_window(live, contact):
    client, app = live
    first = create(client, contact)
    payload = client.get(f"/api/events/{first['event_id']}").json()["payload"]
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda _: send(client, payload).status_code, range(6)))
    assert results == [200] * 6
    assert len(client.get("/api/support/v1/customers", headers=SUPPORT).json()) == 1
    # Simulate crash after Support commits but before the receiver marks inbox done.
    with app.state.db() as c:
        c.execute("DELETE FROM inbox")
    assert send(client, payload).status_code == 200
    with app.state.db() as c:
        assert c.execute("SELECT COUNT(*) FROM idempotency").fetchone()[0] == 1
        assert c.execute("SELECT COUNT(*) FROM inbox").fetchone()[0] == 1


def test_api_validation_auth_and_idempotency_conflict(live, contact):
    client, _ = live
    assert client.get("/api/crm/v1/contacts").status_code == 401
    assert client.get("/api/support/v1/customers").status_code == 401
    assert client.post("/api/crm/v1/contacts", json={**contact, "email": "bad"}, headers=CRM).status_code == 422
    assert client.put("/api/mapping", json={"email": "company"}).status_code == 422
    assert client.get(f"/api/events/{uuid.uuid4()}").status_code == 404
    data = {"external_id": str(uuid.uuid4()), "name": "Maya", "email": contact["email"], "organization": contact["company"], "tier": "growth", "source_version": 1}
    headers = {**SUPPORT, "Idempotency-Key": "stable-request"}
    assert client.put("/api/support/v1/customers", json=data, headers=headers).status_code == 200
    assert client.put("/api/support/v1/customers", json={**data, "name": "Changed"}, headers=headers).status_code == 409


def test_setup_requires_live_checks_and_a_verified_delivery(live, contact):
    client, _ = live
    assert client.post("/api/setup/complete").status_code == 409
    client.post("/api/connections/test")
    assert client.post("/api/setup/complete").status_code == 409
    first = create(client, contact)
    client.post(f"/api/events/{first['event_id']}/replay")
    assert client.post("/api/setup/complete").status_code == 200
    assert client.get("/api/state").json()["setup_complete"]


@pytest.mark.parametrize("live", [True], indirect=True)
def test_worker_automatically_retries_and_recovers(live, contact):
    client, _ = live
    client.put("/api/lab/failure", json={"scenario": "unavailable_service"})
    event_id = create(client, contact)["event_id"]
    deadline = time.monotonic() + 20
    restored = False
    while time.monotonic() < deadline:
        event = client.get(f"/api/events/{event_id}").json()
        if event["status"] == "retrying" and not restored:
            assert event["attempt_log"][0]["status_code"] == 503
            client.put("/api/lab/failure", json={"scenario": "none"})
            restored = True
        if event["status"] == "delivered":
            assert restored and event["attempts"] == 2
            assert [a["status_code"] for a in event["attempt_log"]] == [503, 200]
            return
        time.sleep(0.05)
    raise AssertionError("Automatic worker did not recover within 20 seconds")


def test_restart_restores_interrupted_delivery_and_preserves_data(live, contact):
    client, app = live
    first = create(client, contact)
    with app.state.db() as c:
        c.execute("UPDATE events SET status='delivering' WHERE id=?", (first["event_id"],))
    # Opening a new app lifespan uses the same durable database (no transport mocks).
    restarted = create_app(app.state.database_path, worker=False)

    async def restart():
        async with restarted.router.lifespan_context(restarted):
            pass

    asyncio.run(restart())
    persisted = client.get("/api/state").json()
    assert persisted["contacts"][0]["id"] == first["contact"]["id"]
    assert persisted["events"][0]["status"] == "retrying"
    assert persisted["events"][0]["next_attempt"] == 0


def test_configuration_invalidates_tests_and_bad_saved_key_is_used(live):
    client, _ = live
    client.post("/api/connections/test")
    client.put("/api/configuration", json={"crm_token": "wrong", "support_token": SUPPORT_KEY})
    assert client.get("/api/state").json()["connection_test"] is None
    checks = client.post("/api/connections/test").json()
    assert not checks["crm"]["ok"] and checks["crm"]["code"] == 401
    assert client.post("/api/demo/contact").status_code == 401
    assert client.post("/api/sync").status_code == 401
