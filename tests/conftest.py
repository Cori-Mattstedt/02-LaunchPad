"""Exercise every test over real TCP with an isolated SQLite database."""
import socket
import threading
import time

import httpx
import pytest
import uvicorn

from backend.app import create_app


@pytest.fixture
def launch_server(tmp_path):
    servers = []

    def start(*, worker=False, base_url=None):
        result = start_server(tmp_path / f"test-{len(servers)}.db", worker=worker, base_url=base_url)
        servers.append(result)
        return result[0], result[1]

    yield start
    for client, _app, server, thread, listener in reversed(servers):
        client.close()
        server.should_exit = True
        thread.join(timeout=10)
        listener.close()


def start_server(database, *, worker, base_url):
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    listener.listen(128)
    port = listener.getsockname()[1]
    app = create_app(str(database), base_url or f"http://127.0.0.1:{port}", worker=worker)
    app.state.database_path = str(database)
    server = uvicorn.Server(uvicorn.Config(app, log_level="error"))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
    thread.start()
    deadline = time.monotonic() + 15
    while not server.started and thread.is_alive() and time.monotonic() < deadline:
        time.sleep(0.01)
    if not server.started:
        server.should_exit = True
        thread.join(timeout=5)
        listener.close()
        raise RuntimeError("Test server did not start")
    client = httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=25, trust_env=False)
    return client, app, server, thread, listener


@pytest.fixture
def live(launch_server, request):
    return launch_server(worker=getattr(request, "param", False))


@pytest.fixture
def contact():
    return {"first_name": "Maya", "last_name": "Chen", "email": "maya@customer.example", "company": "Example Customer", "plan": "growth"}
