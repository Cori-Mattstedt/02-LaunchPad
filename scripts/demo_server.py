"""Private subprocess used by demo.mjs; reserves a port and a fresh isolated DB."""
import argparse
import os
from pathlib import Path
import socket
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--database", required=True)
args = parser.parse_args()
database = Path(args.database).resolve()
if not database.is_relative_to(ROOT / "artifacts" / "demo") or database.exists():
    parser.error("The demo requires a new database under artifacts/demo; existing databases are never reused")

# Deliberately public fixtures override inherited real credentials for this child only.
os.environ.update(DATABASE_PATH=str(database), CRM_API_KEY="crm_demo_launchpad",
                  SUPPORT_API_KEY="support_demo_launchpad", WEBHOOK_SECRET="whsec_local_launchpad_only")
import uvicorn
from backend.app import create_app

with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    listener.listen(128)
    port = listener.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    app = create_app(str(database), base_url=url)
    print(f"LAUNCHPAD_DEMO_URL={url}", flush=True)
    uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False)).run(sockets=[listener])
