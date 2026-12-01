# Local configuration

Environment variables must be set before the API starts; `.env` is not loaded automatically.

| Variable            | Default                      | Purpose                                               |
| ------------------- | ---------------------------- | ----------------------------------------------------- |
| `DATABASE_PATH`     | `data/launchpad.db`          | SQLite path, relative to the server working directory |
| `INTERNAL_BASE_URL` | `http://127.0.0.1:8000`      | Actual loopback HTTP base URL used by the integration |
| `CRM_API_KEY`       | `crm_demo_launchpad`         | Key accepted by the fictional CRM API                 |
| `SUPPORT_API_KEY`   | `support_demo_launchpad`     | Key accepted by the fictional Support API             |
| `WEBHOOK_SECRET`    | `whsec_local_launchpad_only` | Shared local HMAC fixture                             |

The default keys are public demonstration fixtures. Enter matching client keys in Setup wizard. Existing wizard-saved keys persist; changing a server key in the environment does not overwrite its saved client configuration. Reset Demo also preserves saved keys.

For another API port, change `INTERNAL_BASE_URL` and the Vite proxy targets. Documentation links are relative. Bind to loopback and use one Uvicorn worker.

For an isolated manual test, set `DATABASE_PATH` to a new path under ignored `artifacts/`. Do not rename or delete a live SQLite database. The automated browser demo reserves its own port and a new database automatically; it never reuses the server on ports 8000 or 5173.
