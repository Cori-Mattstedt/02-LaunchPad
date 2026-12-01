"""Run against a real listening server: python scripts/prove_slice.py."""
import json
import argparse
import os
import time
import httpx

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--base-url", default="http://127.0.0.1:8000")
args = parser.parse_args()
crm_key = os.getenv("CRM_API_KEY", "crm_demo_launchpad")
support_key = os.getenv("SUPPORT_API_KEY", "support_demo_launchpad")

with httpx.Client(base_url=args.base_url, timeout=10, trust_env=False) as client:
    client.get("/api/health").raise_for_status()
    connection = client.get("/api/crm/v1/connection", headers={"Authorization": f"Bearer {crm_key}"})
    connection.raise_for_status()
    created = client.post("/api/crm/v1/contacts", headers={"Authorization": f"Bearer {crm_key}"}, json={
        "first_name": "Maya", "last_name": "Chen", "email": "maya@customer.example", "company": "Example Customer", "plan": "growth"})
    created.raise_for_status()
    contact_id = created.json()["contact"]["id"]
    for _ in range(100):
        response = client.get("/api/support/v1/customers", headers={"Authorization": f"Bearer {support_key}"})
        response.raise_for_status()
        match = next((c for c in response.json() if c["external_id"] == contact_id), None)
        if match:
            assert match["name"] == "Maya Chen"
            print(json.dumps({"crm_connection": connection.json(), "created": created.json(), "verified_webhook_result": match}, indent=2))
            break
        time.sleep(0.3)
    else:
        raise AssertionError("Signed webhook did not synchronize to Support within 30 seconds")
    rejected = client.post("/webhooks/crm", json={"id": "forged"})
    assert rejected.status_code == 401
    print("PASS: real CRM API connection, signed HTTP webhook -> Support API, forged webhook rejected (401).")
