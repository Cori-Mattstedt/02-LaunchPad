"""LaunchPad: two fictional SaaS APIs and a durable integration runner."""
import asyncio
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import asynccontextmanager, contextmanager, suppress
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend.runtime import MutationGate, WorkerRuntime

logger = logging.getLogger("launchpad.worker")

CRM_KEY = os.getenv("CRM_API_KEY", "crm_demo_launchpad")
SUPPORT_KEY = os.getenv("SUPPORT_API_KEY", "support_demo_launchpad")
WEBHOOK_SECRET = os.getenv("WEBHOOK_SECRET", "whsec_local_launchpad_only")


class Contact(BaseModel):
    model_config = ConfigDict(extra="forbid")
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    email: str = Field(pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$", max_length=200)
    company: str = Field(min_length=1, max_length=120)
    plan: Literal["starter", "growth", "enterprise"] = "growth"


class Customer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    external_id: str
    name: str = Field(min_length=1)
    email: str = Field(pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    organization: str = Field(min_length=1)
    tier: Literal["starter", "growth", "enterprise"]
    source_version: int = Field(ge=1)
    mapping_revision: int = Field(default=1, ge=1)


DEFAULT_MAPPING = {"name": "full_name", "email": "email", "organization": "company", "tier": "plan"}


class Mapping(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Literal["full_name", "first_name", "last_name", "company"] = "full_name"
    email: Literal["email"] = "email"
    organization: Literal["company", "full_name"] = "company"
    tier: Literal["plan"] = "plan"


class Configuration(BaseModel):
    crm_token: str = Field(min_length=1, max_length=200)
    support_token: str = Field(min_length=1, max_length=200)


class Failure(BaseModel):
    scenario: Literal["none", "expired_credentials", "invalid_payload", "unavailable_service"]


class ContactRecord(Contact):
    id: uuid.UUID
    version: int = Field(ge=1, strict=True)


class WebhookEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: uuid.UUID
    type: Literal["contact.upserted"]
    data: ContactRecord
    mapping: Mapping | None = None
    mapping_revision: int = Field(default=1, ge=1, strict=True)


class ResetConfirmation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=1, max_length=200)
    confirmation: Literal["RESET DEMO"]


def response_detail(response: httpx.Response) -> str:
    """Flatten downstream errors without escaped JSON or validation input data."""
    try:
        value = response.json()
        while isinstance(value, dict) and "detail" in value:
            value = value["detail"]
        if isinstance(value, str):
            return value[:300]
        if isinstance(value, list):
            return "; ".join(str(item.get("msg", "Invalid request")) for item in value if isinstance(item, dict))[:300]
    except ValueError:
        pass
    return f"Upstream returned HTTP {response.status_code}"


def signature(body: bytes, timestamp: str) -> str:
    return "sha256=" + hmac.new(WEBHOOK_SECRET.encode(), timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()


def create_app(db_path: str | None = None, base_url: str | None = None, worker: bool = True):
    db_path = db_path or os.getenv("DATABASE_PATH", "data/launchpad.db")
    base_url = base_url or os.getenv("INTERNAL_BASE_URL", "http://127.0.0.1:8000")
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def db():
        connection = sqlite3.connect(db_path, timeout=0.25)
        connection.row_factory = sqlite3.Row
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize():
        with db() as c:
            c.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS contacts (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS events (
                    id TEXT PRIMARY KEY, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
                    attempts INTEGER NOT NULL DEFAULT 0, next_attempt REAL NOT NULL DEFAULT 0,
                    created REAL NOT NULL, last_error TEXT, response_code INTEGER);
                CREATE TABLE IF NOT EXISTS attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, time REAL NOT NULL,
                    status_code INTEGER, error TEXT, duration_ms INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS inbox (event_id TEXT PRIMARY KEY, received REAL NOT NULL);
                CREATE TABLE IF NOT EXISTS idempotency (key TEXT PRIMARY KEY, payload_hash TEXT NOT NULL, response TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS demo_contacts (id TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS demo_events (id TEXT PRIMARY KEY, contact_id TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS retired_demo_contacts (id TEXT PRIMARY KEY);
            """)
            if "lease_until" not in {r[1] for r in c.execute("PRAGMA table_info(events)")}:
                c.execute("ALTER TABLE events ADD COLUMN lease_until REAL NOT NULL DEFAULT 0")
            for key, value in {"mapping": DEFAULT_MAPPING, "mapping_revision": 1, "crm_token": CRM_KEY, "support_token": SUPPORT_KEY, "failure": "none", "setup_complete": False}.items():
                c.execute("INSERT OR IGNORE INTO settings VALUES (?, ?)", (key, json.dumps(value)))
            c.execute("INSERT OR IGNORE INTO settings VALUES ('generation', ?)", (json.dumps(str(uuid.uuid4())),))
            c.execute("UPDATE events SET status='retrying', next_attempt=0,lease_until=0 WHERE status='delivering'")

    def setting(key):
        with db() as c:
            row = c.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
            return json.loads(row[0]) if row else None

    def save_setting(key, value):
        with db() as c:
            c.execute("INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, json.dumps(value)))

    def mapping_snapshot():
        with db() as c:
            values = {r["key"]: json.loads(r["value"]) for r in c.execute("SELECT key,value FROM settings WHERE key IN ('mapping','mapping_revision')")}
        return values["mapping"], values["mapping_revision"]

    def map_contact(contact, mapping=None, revision=1):
        source = {**contact, "full_name": f"{contact['first_name']} {contact['last_name']}"}
        return {"external_id": contact["id"], "source_version": contact["version"], "mapping_revision": revision,
                **{target: source[field] for target, field in (mapping or setting("mapping")).items()}}

    async def call(method, path, **kwargs):
        service = "CRM API" if path.startswith("/api/crm/") else "Support API" if path.startswith("/api/support/") else "Webhook receiver"
        headers = {**kwargs.pop("headers", {}), "X-LaunchPad-Generation": app.state.generation}
        try:
            async with httpx.AsyncClient(base_url=base_url, timeout=5, trust_env=False) as client:
                return await client.request(method, path, headers=headers, **kwargs)
        except (httpx.RequestError, httpx.InvalidURL, ValueError) as exc:
            raise HTTPException(503, f"{service} is unreachable or its URL is invalid. Check INTERNAL_BASE_URL and the service.") from exc

    lock = asyncio.Lock()
    gate = MutationGate()
    runtime = WorkerRuntime(worker)
    demo_token = secrets.token_urlsafe(32)
    reset_tokens = {}

    def enqueue(c, payload):
        c.execute("INSERT INTO events(id,payload,created) VALUES (?,?,?)", (payload["id"], json.dumps(payload), time.time()))
        contact_id = payload["data"]["id"]
        if c.execute("SELECT 1 FROM demo_contacts WHERE id=?", (contact_id,)).fetchone():
            c.execute("INSERT INTO demo_events VALUES (?,?)", (payload["id"], contact_id))

    def detach_demo(c, contact_id):
        # A direct API edit transfers the record out of Reset Demo ownership.
        c.execute("DELETE FROM demo_contacts WHERE id=?", (contact_id,))
        c.execute("DELETE FROM demo_events WHERE contact_id=?", (contact_id,))

    def recover_stuck():
        with db() as c:
            recovered = c.execute("UPDATE events SET status='retrying',next_attempt=0,lease_until=0,last_error='Recovered interrupted delivery' WHERE status='delivering' AND lease_until<=?", (time.time(),)).rowcount
        runtime.recovered_events += recovered

    async def deliver(event_id: str | None = None):
        async with lock:
            if gate.resetting:
                raise HTTPException(503, "Demo reset in progress; retry after reset completes")
            recover_stuck()
            with db() as c:
                if event_id:
                    row = c.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
                else:
                    row = c.execute("SELECT * FROM events WHERE status IN ('pending','retrying') AND next_attempt<=? ORDER BY created LIMIT 1", (time.time(),)).fetchone()
                if not row:
                    return None
                event = dict(row)
                c.execute("UPDATE events SET status='delivering',lease_until=? WHERE id=?", (time.time() + 30, event["id"]))
            started = time.monotonic()
            code, error = None, None
            try:
                body = event["payload"].encode()
                timestamp = str(int(time.time()))
                response = await call("POST", "/webhooks/crm", content=body, headers={
                    "Content-Type": "application/json", "X-Webhook-Timestamp": timestamp,
                    "X-Webhook-Signature": signature(body, timestamp)})
                code = response.status_code
                if not response.is_success:
                    error = response_detail(response)
            except HTTPException as exc:
                code, error = exc.status_code, str(exc.detail)
            except Exception as exc:
                runtime.failed(exc)
                logger.error("Delivery %s raised %s; preserving event for retry", event["id"], type(exc).__name__)
                error = f"Unexpected delivery failure ({type(exc).__name__}); safe to retry"
            attempt = event["attempts"] + 1
            retryable = code is None or code >= 500 or code == 429
            status = "delivered" if error is None else ("retrying" if retryable and attempt < 4 else "failed")
            with db() as c:
                c.execute("INSERT INTO attempts(event_id,time,status_code,error,duration_ms) VALUES (?,?,?,?,?)",
                          (event["id"], time.time(), code, error, round((time.monotonic() - started) * 1000)))
                c.execute("UPDATE events SET status=?,attempts=?,next_attempt=?,last_error=?,response_code=?,lease_until=0 WHERE id=?",
                          (status, attempt, time.time() + 2 ** attempt, error, code, event["id"]))
            return {"event_id": event["id"], "status": status, "status_code": code}

    async def run_worker():
        while True:
            runtime.beat()
            before = runtime.error_count
            try:
                if not gate.resetting:
                    await asyncio.wait_for(app.state.deliver(), timeout=15)
                if runtime.error_count == before:
                    runtime.succeeded()
            except Exception as exc:
                runtime.failed(exc)
                logger.error("Worker cycle raised %s; next cycle will recover", type(exc).__name__)
            await asyncio.sleep(0.5)

    @asynccontextmanager
    async def lifespan(app):
        initialize()
        app.state.generation = setting("generation")
        app.state.loop = asyncio.get_running_loop()
        runtime.task = asyncio.create_task(run_worker(), name="launchpad-delivery-worker") if worker else None
        try:
            yield
        finally:
            if runtime.task:
                runtime.task.cancel()
                with suppress(asyncio.CancelledError):
                    await runtime.task

    app = FastAPI(title="LaunchPad · Integration APIs", version="1.0.0", lifespan=lifespan,
                  description="Local synthetic CRM, Support, and integration control plane. Demo keys only; bind to loopback.")
    app.state.db = db
    app.state.deliver = deliver
    app.state.worker_runtime = runtime
    app.state.mutation_gate = gate

    @app.exception_handler(sqlite3.Error)
    async def database_unavailable(_request, exc):
        logger.error("Storage request failed with %s; transaction rolled back", type(exc).__name__)
        return JSONResponse(status_code=503, content={"detail": "Local storage is temporarily unavailable; retry shortly"})

    @app.middleware("http")
    async def protect_mutations(request: Request, call_next):
        mutation = request.method not in ("GET", "HEAD", "OPTIONS")
        guarded = mutation and (request.url.path.startswith("/api/") or request.url.path.startswith("/webhooks/"))
        if not guarded:
            return await call_next(request)
        origin = request.headers.get("origin")
        allowed_origins = {str(request.base_url).rstrip("/"), "http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:4173", "http://localhost:4173"}
        if request.headers.get("sec-fetch-site") == "cross-site" or (origin is not None and origin not in allowed_origins):
            return JSONResponse(status_code=403, content={"detail": "Cross-site mutations are not allowed in the local sandbox"})
        generation = request.headers.get("x-launchpad-generation")
        if generation is not None and generation != app.state.generation:
            return JSONResponse(status_code=409, content={"detail": "This operation belongs to a previous demo generation"})
        if request.url.path == "/api/demo/reset":
            return await call_next(request)
        if not await gate.enter():
            return JSONResponse(status_code=503, content={"detail": "Demo reset in progress; retry shortly"})
        try:
            return await call_next(request)
        finally:
            await gate.leave()

    def auth(system, authorization):
        if system == "support" and setting("failure") == "unavailable_service":
            raise HTTPException(503, "Support is unavailable (controlled failure)")
        if system == "support" and setting("failure") == "expired_credentials":
            raise HTTPException(401, "Support credential expired (controlled failure)")
        expected = CRM_KEY if system == "crm" else SUPPORT_KEY
        if authorization != f"Bearer {expected}":
            raise HTTPException(401, f"{system.upper()} credential is invalid or expired")

    @app.get("/api/crm/v1/connection", tags=["19-AI-89 CRM"])
    def crm_connection(authorization: str = Header(default="")):
        auth("crm", authorization)
        return {"system": "19-AI-89 CRM", "status": "connected", "workspace": "19-AI-89 (synthetic)"}

    @app.get("/api/support/v1/connection", tags=["19-AI-89 Support"])
    def support_connection(authorization: str = Header(default="")):
        auth("support", authorization)
        return {"system": "19-AI-89 Support", "status": "connected"}

    @app.get("/api/crm/v1/contacts", tags=["19-AI-89 CRM"])
    def contacts(authorization: str = Header(default="")):
        auth("crm", authorization)
        with db() as c:
            return [dict(json.loads(r["data"]), id=r["id"], version=r["version"]) for r in c.execute("SELECT * FROM contacts ORDER BY rowid DESC")]

    @app.post("/api/crm/v1/contacts", status_code=201, tags=["19-AI-89 CRM"])
    def create_contact(contact: Contact, authorization: str = Header(default=""), x_launchpad_demo_token: str = Header(default="")):
        auth("crm", authorization)
        contact_id, event_id = str(uuid.uuid4()), str(uuid.uuid4())
        data = {**contact.model_dump(), "id": contact_id, "version": 1}
        mapping, revision = mapping_snapshot()
        payload = {"id": event_id, "type": "contact.upserted", "data": data.copy(), "mapping": mapping, "mapping_revision": revision}
        if setting("failure") == "invalid_payload":
            payload["data"]["email"] = "invalid-email-injected-by-lab"
        with db() as c:
            c.execute("INSERT INTO contacts VALUES (?,?,1)", (contact_id, json.dumps(contact.model_dump())))
            if hmac.compare_digest(x_launchpad_demo_token.encode(), demo_token.encode()):
                c.execute("INSERT INTO demo_contacts VALUES (?)", (contact_id,))
            enqueue(c, payload)
        return {"contact": data, "event_id": event_id}

    @app.put("/api/crm/v1/contacts/{contact_id}", tags=["19-AI-89 CRM"])
    def update_contact(contact_id: str, contact: Contact, authorization: str = Header(default="")):
        auth("crm", authorization)
        event_id = str(uuid.uuid4())
        mapping, revision = mapping_snapshot()
        with db() as c:
            c.execute("BEGIN IMMEDIATE")
            row = c.execute("SELECT version FROM contacts WHERE id=?", (contact_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Contact not found")
            detach_demo(c, contact_id)
            version = row[0] + 1
            data = {**contact.model_dump(), "id": contact_id, "version": version}
            c.execute("UPDATE contacts SET data=?,version=? WHERE id=?", (json.dumps(contact.model_dump()), version, contact_id))
            payload = {"id": event_id, "type": "contact.upserted", "data": data, "mapping": mapping, "mapping_revision": revision}
            enqueue(c, payload)
        return {"contact": data, "event_id": event_id}

    @app.get("/api/support/v1/customers", tags=["19-AI-89 Support"])
    def customers(authorization: str = Header(default="")):
        auth("support", authorization)
        with db() as c:
            return [json.loads(r[0]) for r in c.execute("SELECT data FROM customers ORDER BY rowid DESC")]

    @app.put("/api/support/v1/customers", tags=["19-AI-89 Support"])
    def upsert_customer(customer: Customer, authorization: str = Header(default=""), idempotency_key: str = Header(min_length=1, max_length=200)):
        auth("support", authorization)
        data = customer.model_dump()
        digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
        with db() as c:
            c.execute("BEGIN IMMEDIATE")
            if c.execute("SELECT 1 FROM retired_demo_contacts WHERE id=?", (customer.external_id,)).fetchone():
                raise HTTPException(409, "This demo contact was retired by Reset Demo")
            prior = c.execute("SELECT * FROM idempotency WHERE key=?", (idempotency_key,)).fetchone()
            if prior:
                if prior["payload_hash"] != digest:
                    raise HTTPException(409, "Idempotency key was already used with different data")
                return json.loads(prior["response"])
            existing = c.execute("SELECT data FROM customers WHERE id=?", (customer.external_id,)).fetchone()
            previous = json.loads(existing[0]) if existing else None
            applied = previous is None or (previous["source_version"], previous.get("mapping_revision", 1)) < (customer.source_version, customer.mapping_revision)
            if applied:
                if not c.execute("SELECT 1 FROM demo_events WHERE id=? AND contact_id=?", (idempotency_key, customer.external_id)).fetchone():
                    detach_demo(c, customer.external_id)
                c.execute("INSERT INTO customers VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version",
                          (customer.external_id, json.dumps(data), customer.source_version))
            result = {"external_id": customer.external_id, "applied": applied}
            c.execute("INSERT INTO idempotency VALUES (?,?,?)", (idempotency_key, digest, json.dumps(result)))
        return result

    @app.post("/webhooks/crm", tags=["Webhooks"])
    async def webhook(request: Request, x_webhook_timestamp: str = Header(default=""), x_webhook_signature: str = Header(default="")):
        body = await request.body()
        fresh = bool(re.fullmatch(r"[0-9]{1,12}", x_webhook_timestamp)) and abs(time.time() - int(x_webhook_timestamp)) <= 300
        signature_shape = bool(re.fullmatch(r"sha256=[0-9a-f]{64}", x_webhook_signature))
        if not fresh or not signature_shape or not hmac.compare_digest(signature(body, x_webhook_timestamp).encode("ascii"), x_webhook_signature.encode("utf-8")):
            raise HTTPException(401, "Invalid signature or timestamp outside 300-second window")
        try:
            parsed = WebhookEvent.model_validate_json(body)
            event = parsed.model_dump(mode="json")
            mapping = (parsed.mapping.model_dump() if parsed.mapping else setting("mapping"))
            revision = parsed.mapping_revision
        except ValidationError as exc:
            raise HTTPException(422, "Invalid contact.upserted event schema") from exc
        with db() as c:
            if c.execute("SELECT 1 FROM retired_demo_contacts WHERE id=?", (event["data"]["id"],)).fetchone():
                raise HTTPException(409, "This demo contact was retired by Reset Demo")
            if c.execute("SELECT 1 FROM inbox WHERE event_id=?", (event["id"],)).fetchone():
                return {"status": "duplicate", "event_id": event["id"]}
        response = await call("PUT", "/api/support/v1/customers", json=map_contact(event["data"], mapping, revision), headers={
            "Authorization": f"Bearer {setting('support_token')}", "Idempotency-Key": event["id"]})
        if not response.is_success:
            raise HTTPException(response.status_code, f"Support API: {response_detail(response)}")
        with db() as c:
            c.execute("INSERT OR IGNORE INTO inbox VALUES (?,?)", (event["id"], time.time()))
        return {"status": "processed", "event_id": event["id"]}

    @app.get("/api/health", tags=["LaunchPad"])
    def health():
        report = runtime.report()
        try:
            with db() as c:
                c.execute("SELECT 1 FROM settings LIMIT 1").fetchone()
            storage = "ok"
        except sqlite3.Error:
            storage = "unavailable"
        healthy = report["status"] == "healthy" and storage == "ok"
        return JSONResponse(status_code=200 if healthy else 503, content={"status": "ok" if healthy else "degraded", "storage": storage, "worker_enabled": worker, "worker": report, "resetting": gate.resetting})

    @app.get("/api/state", tags=["LaunchPad"])
    def state():
        with db() as c:
            events = [dict(r) for r in c.execute("SELECT id,status,attempts,created,next_attempt,last_error,response_code FROM events ORDER BY created DESC LIMIT 100")]
            counts = dict(c.execute("SELECT status,COUNT(*) FROM events GROUP BY status").fetchall())
            total = c.execute("SELECT COUNT(*) FROM events").fetchone()[0]
            return {"contacts": contacts(f"Bearer {CRM_KEY}"),
                    "customers": [json.loads(r[0]) for r in c.execute("SELECT data FROM customers ORDER BY rowid DESC")],
                    "events": events, "counts": counts, "total_events": total,
                    "mapping": setting("mapping"), "mapping_revision": setting("mapping_revision"), "failure": setting("failure"),
                    "setup_complete": setting("setup_complete"), "connection_test": setting("connection_test"),
                    "worker_enabled": worker, "worker": runtime.report(), "resetting": gate.resetting,
                    "demo": {"managed_contacts": c.execute("SELECT COUNT(*) FROM demo_contacts").fetchone()[0]}}

    @app.put("/api/configuration", tags=["LaunchPad"])
    def configure(config: Configuration):
        save_setting("crm_token", config.crm_token)
        save_setting("support_token", config.support_token)
        save_setting("connection_test", None)
        save_setting("setup_complete", False)
        return {"saved": True}

    @app.post("/api/connections/test", tags=["LaunchPad"])
    async def test_connections():
        results = {}
        for system in ("crm", "support"):
            started = time.monotonic()
            try:
                response = await call("GET", f"/api/{system}/v1/connection", headers={"Authorization": f"Bearer {setting(system + '_token')}"})
                try:
                    data = response.json()
                except ValueError:
                    raise HTTPException(502, f"{system.upper()} API returned invalid JSON")
                valid = isinstance(data, dict) and data.get("status") == "connected"
                results[system] = {"ok": response.is_success and valid, "code": response.status_code if not response.is_success or valid else 502, "latency_ms": round((time.monotonic() - started) * 1000), "detail": data if valid else response_detail(response)}
            except HTTPException as exc:
                results[system] = {"ok": False, "code": exc.status_code, "detail": str(exc.detail)}
        results["tested_at"] = time.time()
        save_setting("connection_test", results)
        return results

    @app.put("/api/mapping", tags=["LaunchPad"])
    def update_mapping(mapping: Mapping):
        with db() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("UPDATE settings SET value=? WHERE key='mapping'", (json.dumps(mapping.model_dump()),))
            c.execute("UPDATE settings SET value=CAST(CAST(value AS INTEGER)+1 AS TEXT) WHERE key='mapping_revision'")
        return {"mapping": mapping.model_dump(), "applies_to": "new events and future syncs"}

    @app.post("/api/setup/complete", tags=["LaunchPad"])
    def complete_setup():
        result = setting("connection_test")
        if not result or time.time() - result["tested_at"] > 300 or not all(result[s]["ok"] for s in ("crm", "support")):
            raise HTTPException(409, "Pass both connection tests within the last five minutes first")
        if setting("failure") != "none":
            raise HTTPException(409, "Clear the failure scenario before completing setup")
        with db() as c:
            if not c.execute("SELECT COUNT(*) FROM inbox").fetchone()[0]:
                raise HTTPException(409, "Verify at least one signed webhook delivery first")
        save_setting("setup_complete", True)
        return {"complete": True}

    @app.post("/api/sync", tags=["LaunchPad"])
    async def sync():
        response = await call("GET", "/api/crm/v1/contacts", headers={"Authorization": f"Bearer {setting('crm_token')}"})
        if not response.is_success:
            raise HTTPException(response.status_code, f"CRM API: {response_detail(response)}")
        try:
            records = TypeAdapter(list[ContactRecord]).validate_json(response.content)
        except ValidationError as exc:
            raise HTTPException(502, "CRM API returned an invalid contact list; no events were queued") from exc
        # Batch reads the real CRM API and queues durable, signed delivery per record.
        queued = []
        mapping, revision = mapping_snapshot()
        with db() as c:
            for record in records:
                contact = record.model_dump(mode="json")
                event_id = str(uuid.uuid4())
                payload = {"id": event_id, "type": "contact.upserted", "data": contact, "mapping": mapping, "mapping_revision": revision}
                enqueue(c, payload)
                queued.append(event_id)
        return {"queued": len(queued), "event_ids": queued}

    @app.post("/api/demo/contact", status_code=201, tags=["LaunchPad"])
    async def demo_contact():
        with db() as c:
            count = c.execute("SELECT COUNT(*) FROM contacts").fetchone()[0]
        samples = [("Maya", "Chen", "Example Customer", "growth"), ("Elias", "Brooks", "Orbit Supply", "enterprise"),
                   ("Amara", "Okafor", "Fern & Field", "starter"), ("Leo", "Martinez", "Beacon Studio", "growth")]
        first, last, company, plan = samples[count % len(samples)]
        response = await call("POST", "/api/crm/v1/contacts", json={"first_name": first, "last_name": last,
            "email": f"{first.lower()}.{count + 1}@{['customer','orbit','fern','beacon'][count % 4]}.example", "company": company, "plan": plan},
            headers={"Authorization": f"Bearer {setting('crm_token')}", "X-LaunchPad-Demo-Token": demo_token})
        if not response.is_success:
            raise HTTPException(response.status_code, f"CRM API: {response_detail(response)}")
        try:
            data = response.json()
            ContactRecord.model_validate(data["contact"])
            uuid.UUID(data["event_id"])
            return data
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            raise HTTPException(502, "CRM API returned an invalid create-contact response") from exc

    @app.put("/api/lab/failure", tags=["Failure lab"])
    def set_failure(failure: Failure):
        save_setting("failure", failure.scenario)
        save_setting("connection_test", None)
        return {"scenario": failure.scenario}

    @app.get("/api/events/{event_id}", tags=["LaunchPad"])
    def event_detail(event_id: str):
        with db() as c:
            row = c.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Event not found")
            return {**dict(row), "payload": json.loads(row["payload"]), "attempt_log": [dict(a) for a in c.execute("SELECT * FROM attempts WHERE event_id=? ORDER BY id", (event_id,))]}

    @app.post("/api/events/{event_id}/replay", tags=["LaunchPad"])
    async def replay(event_id: str):
        # The same immutable event ID is re-signed; the inbox and Support key prevent a second write.
        with db() as c:
            row = c.execute("SELECT status FROM events WHERE id=?", (event_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Event not found")
        return await deliver(event_id)

    @app.post("/api/demo/reset/prepare", tags=["Demo reset"])
    def prepare_reset():
        now = time.monotonic()
        for token, preview in list(reset_tokens.items()):
            if preview["expires"] < now:
                reset_tokens.pop(token, None)
        # Bounded, in-memory, one-use confirmations are never saved as credentials.
        if len(reset_tokens) >= 32:
            raise HTTPException(429, "Too many reset previews; wait one minute")
        with db() as c:
            ids = {r[0] for r in c.execute("SELECT id FROM demo_contacts")}
            events = c.execute("SELECT COUNT(*) FROM demo_events").fetchone()[0]
            preserved = c.execute("SELECT COUNT(*) FROM contacts").fetchone()[0] - len(ids)
        token = secrets.token_urlsafe(32)
        reset_tokens[token] = {"expires": now + 60, "generation": app.state.generation, "ids": ids}
        return {"token": token, "expires_in_seconds": 60, "managed_contacts": len(ids), "managed_events": events,
                "preserved_contacts": preserved, "replacement_contacts": 3,
                "scope": "Only app-owned demo records and their delivery history. Manual/API records and saved credentials are preserved."}

    @app.post("/api/demo/reset", tags=["Demo reset"])
    async def reset_demo(confirmation: ResetConfirmation):
        preview = reset_tokens.pop(confirmation.token, None)
        if preview is None or preview["expires"] < time.monotonic() or preview["generation"] != app.state.generation:
            raise HTTPException(409, "Reset confirmation expired or was already used; review a new preview")
        if gate.resetting:
            raise HTTPException(409, "A demo reset is already in progress")
        try:
            async with gate.reset():
                async with asyncio.timeout(10):
                    async with lock:
                        generation = str(uuid.uuid4())
                        with db() as c:
                            c.execute("BEGIN IMMEDIATE")
                            ids = {r[0] for r in c.execute("SELECT id FROM demo_contacts")}
                            if ids != preview["ids"]:
                                raise HTTPException(409, "Demo records changed; review a new reset preview")
                            c.execute("INSERT OR IGNORE INTO retired_demo_contacts SELECT id FROM demo_contacts")
                            c.execute("DELETE FROM attempts WHERE event_id IN (SELECT id FROM demo_events)")
                            c.execute("DELETE FROM inbox WHERE event_id IN (SELECT id FROM demo_events)")
                            c.execute("DELETE FROM idempotency WHERE key IN (SELECT id FROM demo_events)")
                            c.execute("DELETE FROM events WHERE id IN (SELECT id FROM demo_events)")
                            c.execute("DELETE FROM customers WHERE id IN (SELECT id FROM demo_contacts)")
                            c.execute("DELETE FROM contacts WHERE id IN (SELECT id FROM demo_contacts)")
                            c.execute("DELETE FROM demo_events")
                            c.execute("DELETE FROM demo_contacts")
                            revision = int(c.execute("SELECT value FROM settings WHERE key='mapping_revision'").fetchone()[0]) + 1
                            for key, value in {"mapping": DEFAULT_MAPPING, "mapping_revision": revision, "failure": "none", "setup_complete": False, "connection_test": None, "generation": generation}.items():
                                c.execute("INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, json.dumps(value)))
                            for first, last, company, domain, plan in [("Maya", "Chen", "Example Customer", "customer", "growth"), ("Elias", "Brooks", "Orbit Supply", "orbit", "enterprise"), ("Amara", "Okafor", "Fern & Field", "fern", "starter")]:
                                contact_id, event_id = str(uuid.uuid4()), str(uuid.uuid4())
                                contact = {"first_name": first, "last_name": last, "company": company, "email": f"{first.lower()}@{domain}.example", "plan": plan}
                                c.execute("INSERT INTO contacts VALUES (?,?,1)", (contact_id, json.dumps(contact)))
                                c.execute("INSERT INTO demo_contacts VALUES (?)", (contact_id,))
                                enqueue(c, {"id": event_id, "type": "contact.upserted", "data": {**contact, "id": contact_id, "version": 1}, "mapping": DEFAULT_MAPPING, "mapping_revision": revision})
                        app.state.generation = generation
                        reset_tokens.clear()
                        return {"reset": True, "removed_contacts": len(ids), "replacement_contacts": 3, "preserved_credentials": True, "generation": generation}
        except TimeoutError as exc:
            raise HTTPException(409, "Reset could not safely drain in-progress operations; no demo data was reset. Try again.") from exc
        except RuntimeError as exc:
            raise HTTPException(409, "A demo reset is already in progress; review a new preview after it completes") from exc

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "[::1]"])

    frontend = Path(__file__).resolve().parent.parent / "dist"
    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="dashboard")
    return app


app = create_app()
