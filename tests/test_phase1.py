"""Regression cases from Claude's audit, using real TCP plus explicit fault injection."""
import asyncio
import importlib
import json
import socket
import sqlite3
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

import httpx
import pytest

from backend.app import CRM_KEY, SUPPORT_KEY, signature

CRM = {"Authorization": f"Bearer {CRM_KEY}"}
SUPPORT = {"Authorization": f"Bearer {SUPPORT_KEY}"}


def eventually(read, predicate, timeout=20):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        result = read()
        if predicate(result):
            return result
        time.sleep(0.05)
    raise AssertionError(f"Condition did not become true; last observation: {result}")


def create(client, contact):
    response = client.post("/api/crm/v1/contacts", headers=CRM, json=contact)
    assert response.status_code == 201, response.text
    return response.json()


def payload(client, event_id):
    return client.get(f"/api/events/{event_id}").json()["payload"]


def send(client, value):
    body = value if isinstance(value, bytes) else json.dumps(value).encode()
    stamp = str(int(time.time()))
    return client.post("/webhooks/crm", content=body, headers={"X-Webhook-Timestamp": stamp, "X-Webhook-Signature": signature(body, stamp), "Content-Type": "application/json"})


@contextmanager
def upstream(status, body):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.reply()

        def do_POST(self):
            self.reply()

        def reply(self):
            if self.headers.get("Content-Length"):
                self.rfile.read(int(self.headers["Content-Length"]))
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_worker_survives_unexpected_event_exception(launch_server, contact, monkeypatch):
    original = httpx.AsyncClient.request
    injected = threading.Event()

    async def fail_once(client, method, url, **kwargs):
        if str(url) == "/webhooks/crm" and not injected.is_set():
            injected.set()
            raise RuntimeError("deliberate transport failure for regression test")
        return await original(client, method, url, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "request", fail_once)
    client, _ = launch_server(worker=True)
    event = create(client, contact)["event_id"]
    result = eventually(lambda: client.get(f"/api/events/{event}").json(), lambda e: e["status"] == "delivered")
    assert injected.is_set() and result["attempts"] == 2
    assert "RuntimeError" in result["attempt_log"][0]["error"]
    assert client.get("/api/health").json()["worker"]["error_count"] >= 1
    assert client.get("/api/health").status_code == 200


def test_storage_fault_after_delivery_recovers_lease_without_restart(launch_server, contact, monkeypatch):
    client, app = launch_server(worker=True)
    original = httpx.AsyncClient.request
    connection = sqlite3.connect(app.state.database_path, check_same_thread=False)
    injected = threading.Event()

    async def lock_after_delivery(http, method, url, **kwargs):
        response = await original(http, method, url, **kwargs)
        if str(url) == "/webhooks/crm" and not injected.is_set():
            connection.execute("BEGIN IMMEDIATE")
            injected.set()
        return response

    monkeypatch.setattr(httpx.AsyncClient, "request", lock_after_delivery)
    try:
        event_id = create(client, contact)["event_id"]
        assert injected.wait(timeout=10)
        unhealthy = eventually(lambda: client.get("/api/health"), lambda r: r.json()["worker"]["error_count"] > 0)
        assert unhealthy.status_code == 503
        assert unhealthy.json()["worker"]["alive"]
        connection.rollback()
        with app.state.db() as c:
            c.execute("UPDATE events SET lease_until=0 WHERE id=?", (event_id,))
        eventually(lambda: client.get(f"/api/events/{event_id}").json(), lambda e: e["status"] == "delivered")
        report = client.get("/api/health").json()
        assert report["worker"]["recovered_events"] >= 1
        assert len(client.get("/api/support/v1/customers", headers=SUPPORT).json()) == 1
    finally:
        connection.rollback()
        connection.close()


def test_cancelled_worker_is_unhealthy_not_merely_enabled(launch_server):
    client, app = launch_server(worker=True)
    app.state.loop.call_soon_threadsafe(app.state.worker_runtime.task.cancel)
    response = eventually(lambda: client.get("/api/health"), lambda r: r.json()["worker"]["status"] == "stopped")
    assert response.status_code == 503
    assert response.json()["worker_enabled"] is True
    assert response.json()["worker"]["alive"] is False


def test_disabled_worker_does_not_report_healthy(live):
    client, _ = live
    response = client.get("/api/health")
    assert response.status_code == 503
    assert response.json()["worker"]["status"] == "disabled"


def test_stale_heartbeat_reports_unhealthy_while_task_is_alive(launch_server):
    client, app = launch_server(worker=True)
    entered, release = threading.Event(), threading.Event()
    original = app.state.deliver

    async def pause_dispatch():
        entered.set()
        while not release.is_set():
            await asyncio.sleep(0.01)
        return await original()

    app.state.deliver = pause_dispatch
    try:
        assert entered.wait(timeout=5)
        app.state.worker_runtime.heartbeat_clock = time.monotonic() - 100
        response = client.get("/api/health")
        assert response.status_code == 503
        assert response.json()["worker"]["status"] == "stalled"
        assert response.json()["worker"]["alive"]
    finally:
        release.set()
    eventually(lambda: client.get("/api/health"), lambda r: r.status_code == 200)


@pytest.mark.parametrize("invalid", [False, True])
def test_unreachable_or_invalid_api_url_returns_controlled_errors(launch_server, contact, invalid):
    with socket.socket() as reserved:
        reserved.bind(("127.0.0.1", 0)) # Reserved but not listening: deterministic connection refusal.
        base = "http://[invalid" if invalid else f"http://127.0.0.1:{reserved.getsockname()[1]}"
        client, _ = launch_server(base_url=base)
        for route in ("/api/sync", "/api/demo/contact"):
            response = client.post(route)
            assert response.status_code == 503
            assert "CRM API" in response.json()["detail"]
        checks = client.post("/api/connections/test").json()
        assert not checks["crm"]["ok"] and not checks["support"]["ok"]
        event_id = create(client, contact)["event_id"]
        result = client.post(f"/api/events/{event_id}/replay").json()
        assert result["status"] == "retrying" and result["status_code"] == 503
        assert send(client, payload(client, event_id)).status_code == 503


@pytest.mark.parametrize("route", ["/api/sync", "/api/demo/contact", "/api/connections/test"])
def test_upstream_invalid_json_is_not_an_uncontrolled_500(launch_server, route):
    with upstream(200, b"not-json") as base:
        client, _ = launch_server(base_url=base)
        response = client.post(route)
        if route == "/api/connections/test":
            assert response.status_code == 200
            assert not response.json()["crm"]["ok"]
            assert response.json()["crm"]["code"] == 502
        else:
            assert response.status_code == 502
        assert client.get("/api/state").json()["total_events"] == 0


def test_sync_rejects_malformed_contact_list_atomically(launch_server):
    with upstream(200, b'[{}, {"invalid":"data"}]') as base:
        client, _ = launch_server(base_url=base)
        assert client.post("/api/sync").status_code == 502
        assert client.get("/api/state").json()["total_events"] == 0


def test_receiver_429_is_retryable(launch_server, contact):
    with upstream(429, b'{"detail":"Rate limit reached"}') as base:
        client, _ = launch_server(base_url=base)
        event_id = create(client, contact)["event_id"]
        result = client.post(f"/api/events/{event_id}/replay").json()
        assert result["status_code"] == 429 and result["status"] == "retrying"
        detail = client.get(f"/api/events/{event_id}").json()
        assert detail["last_error"] == "Rate limit reached"


@pytest.mark.parametrize("header,value", [(b"x-webhook-signature", b"sha256=\xff"), (b"x-webhook-timestamp", b"\xff"), (b"x-webhook-timestamp", b"9" * 100)])
def test_malformed_signature_headers_return_401(live, header, value):
    client, _ = live
    headers = {b"x-webhook-timestamp": str(int(time.time())).encode(), b"x-webhook-signature": b"sha256=" + b"a" * 64}
    headers[header] = value
    assert client.post("/webhooks/crm", content=b"{}", headers=headers).status_code == 401


def test_signed_contact_without_plan_uses_validated_default(live, contact):
    client, _ = live
    value = {"id": str(uuid.uuid4()), "type": "contact.upserted", "data": {**contact, "id": str(uuid.uuid4()), "version": 1}}
    value["data"].pop("plan")
    response = send(client, value)
    assert response.status_code == 200, response.text
    assert client.get("/api/support/v1/customers", headers=SUPPORT).json()[0]["tier"] == "growth"


@pytest.mark.parametrize("body", [b"{", b"\xff", b"[]", b"null", b'{"id":1}', b'{"type":"other"}'])
def test_signed_invalid_payload_returns_422_without_writes(live, body):
    client, _ = live
    assert send(client, body).status_code == 422
    assert client.get("/api/state").json()["customers"] == []


def test_downstream_error_is_human_readable(live, contact):
    client, _ = live
    client.put("/api/lab/failure", json={"scenario":"unavailable_service"})
    event_id = create(client, contact)["event_id"]
    client.post(f"/api/events/{event_id}/replay")
    assert client.get(f"/api/events/{event_id}").json()["last_error"] == "Support API: Support is unavailable (controlled failure)"


def test_host_and_origin_guards_protect_bodyless_controls(live):
    client, _ = live
    assert client.get("/api/state", headers={"Host":"attacker.example"}).status_code == 400
    assert client.post("/api/sync", headers={"Origin":"https://attacker.example"}).status_code == 403
    assert client.post("/api/demo/contact", headers={"Sec-Fetch-Site":"cross-site"}).status_code == 403
    assert client.post("/api/connections/test", headers={"Origin":"http://127.0.0.1:5173"}).status_code == 200


def test_unknown_contact_update_is_404(live, contact):
    client, _ = live
    assert client.put(f"/api/crm/v1/contacts/{uuid.uuid4()}", headers=CRM, json=contact).status_code == 404


def test_reset_requires_confirmation_preserves_unowned_data_and_blocks_old_events(live, contact):
    client, app = live
    manual = create(client, contact)
    client.post(f"/api/events/{manual['event_id']}/replay")
    demo = client.post("/api/demo/contact").json()
    old_payload = payload(client, demo["event_id"])
    client.post(f"/api/events/{demo['event_id']}/replay")
    with app.state.db() as c:
        c.execute("CREATE TABLE unrelated_notes (note TEXT)")
        c.execute("INSERT INTO unrelated_notes VALUES ('keep me')")
        old_generation = json.loads(c.execute("SELECT value FROM settings WHERE key='generation'").fetchone()[0])
        c.execute("UPDATE settings SET value=? WHERE key='support_token'", (json.dumps("saved-private-test-key"),))
    before = client.get("/api/state").json()
    assert client.post("/api/demo/reset", json={}).status_code == 422
    assert client.post("/api/demo/reset", json={"token":"missing","confirmation":"RESET DEMO"}).status_code == 409
    preview = client.post("/api/demo/reset/prepare").json()
    assert preview["managed_contacts"] == 1 and preview["preserved_contacts"] == 1
    assert client.post("/api/demo/reset", json={"token":preview["token"],"confirmation":"reset demo"}).status_code == 422
    assert len(client.get("/api/state").json()["contacts"]) == len(before["contacts"])
    confirmed = {"token":preview["token"],"confirmation":"RESET DEMO"}
    assert client.post("/api/demo/reset", json=confirmed).status_code == 200
    assert client.post("/api/demo/reset", json=confirmed).status_code == 409
    after = client.get("/api/state").json()
    assert len(after["contacts"]) == 4 and after["demo"]["managed_contacts"] == 3
    assert any(c["id"] == manual["contact"]["id"] for c in after["contacts"])
    assert any(c["external_id"] == manual["contact"]["id"] for c in after["customers"])
    assert client.get(f"/api/events/{manual['event_id']}").status_code == 200
    assert client.get(f"/api/events/{demo['event_id']}").status_code == 404
    assert send(client, old_payload).status_code == 409
    assert client.post("/api/demo/contact", headers={"X-LaunchPad-Generation":old_generation}).status_code == 409
    with app.state.db() as c:
        assert c.execute("SELECT note FROM unrelated_notes").fetchone()[0] == "keep me"
        assert json.loads(c.execute("SELECT value FROM settings WHERE key='support_token'").fetchone()[0]) == "saved-private-test-key"
        assert c.execute("SELECT COUNT(*) FROM idempotency WHERE key=?", (manual["event_id"],)).fetchone()[0] == 1


def test_reset_preview_expires_without_mutation(live, monkeypatch):
    client, _ = live
    module = importlib.import_module("backend.app")
    clock = [time.monotonic()]
    monkeypatch.setattr(module, "time", SimpleNamespace(time=time.time, monotonic=lambda: clock[0]))
    preview = client.post("/api/demo/reset/prepare").json()
    clock[0] += 61
    assert client.post("/api/demo/reset", json={"token":preview["token"],"confirmation":"RESET DEMO"}).status_code == 409
    assert client.get("/api/state").json()["contacts"] == []


def test_manual_edit_detaches_demo_ownership(live, contact):
    client, _ = live
    demo = client.post("/api/demo/contact").json()
    contact_id = demo["contact"]["id"]
    assert client.put(f"/api/crm/v1/contacts/{contact_id}", headers=CRM, json={**contact, "first_name":"Manually edited"}).status_code == 200
    preview = client.post("/api/demo/reset/prepare").json()
    assert preview["managed_contacts"] == 0
    assert client.post("/api/demo/reset", json={"token":preview["token"],"confirmation":"RESET DEMO"}).status_code == 200
    assert any(c["id"] == contact_id for c in client.get("/api/state").json()["contacts"])


def test_reset_drains_inflight_webhook_and_does_not_resurrect_data(live, monkeypatch):
    client, app = live
    demo = client.post("/api/demo/contact").json()
    event_id = demo["event_id"]
    preview = client.post("/api/demo/reset/prepare").json()
    original = httpx.AsyncClient.request
    entered, release = threading.Event(), threading.Event()

    async def paused(http, method, url, **kwargs):
        if method == "PUT" and str(url) == "/api/support/v1/customers":
            entered.set()
            while not release.is_set():
                await asyncio.sleep(0.01)
        return await original(http, method, url, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "request", paused)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            replay = pool.submit(client.post, f"/api/events/{event_id}/replay")
            assert entered.wait(timeout=5)
            reset = pool.submit(client.post, "/api/demo/reset", json={"token":preview["token"],"confirmation":"RESET DEMO"})
            eventually(lambda: client.get("/api/state").json(), lambda s: s["resetting"])
            assert client.post("/api/demo/contact").status_code == 503
            release.set()
            assert replay.result(timeout=15).json()["status"] == "retrying"
            assert reset.result(timeout=15).status_code == 200
        assert client.get(f"/api/events/{event_id}").status_code == 404
        assert not any(c["external_id"] == demo["contact"]["id"] for c in client.get("/api/state").json()["customers"])
    finally:
        release.set()


def test_reset_storage_contention_rolls_back_and_reopens_gate(live):
    client, app = live
    demo = client.post("/api/demo/contact").json()
    preview = client.post("/api/demo/reset/prepare").json()
    with sqlite3.connect(app.state.database_path) as blocker:
        blocker.execute("BEGIN IMMEDIATE")
        response = client.post("/api/demo/reset", json={"token":preview["token"],"confirmation":"RESET DEMO"})
        assert response.status_code == 503
        blocker.rollback()
    state = client.get("/api/state").json()
    assert not state["resetting"]
    assert [c["id"] for c in state["contacts"]] == [demo["contact"]["id"]]
