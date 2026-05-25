# QuickTask Sync Service

Small Fastify service for pairing QuickTask devices and syncing copy items,
images, and the latest clipboard value.

## Local run

```powershell
npm install
$env:QUICKTASK_DATABASE_PATH = "$PWD\data\quicktask.sqlite"
$env:QUICKTASK_IMAGE_ROOT = "$PWD\data\images"
$env:QUICKTASK_PUBLIC_BASE_URL = "http://localhost:8080"
$env:QUICKTASK_TOKEN_SECRET = "replace-with-a-random-secret-at-least-16-chars"
$env:QUICKTASK_BOOTSTRAP_SECRET = "replace-with-a-random-bootstrap-secret"
$env:QUICKTASK_PORT = "8080"
npm start
```

Health check:

```powershell
curl http://localhost:8080/health
```

Expected response:

```json
{"ok":true}
```

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `QUICKTASK_DATABASE_PATH` | No | `/data/quicktask.sqlite` | SQLite database path. |
| `QUICKTASK_IMAGE_ROOT` | No | `/data/images` | Directory for uploaded images and thumbnails. |
| `QUICKTASK_PUBLIC_BASE_URL` | Yes | None | Public URL used by clients. |
| `QUICKTASK_TOKEN_SECRET` | Yes | None | Secret used to hash device tokens. Use a long random value. |
| `QUICKTASK_BOOTSTRAP_SECRET` | No | None | Optional emergency secret for creating the first pairing code with `x-quicktask-bootstrap-secret`. Use at least 16 characters. |
| `QUICKTASK_PORT` | No | `8080` | HTTP listen port. |

## Docker run

Edit `compose.yaml` before first use:

- Set `QUICKTASK_PUBLIC_BASE_URL` to the HTTPS hostname clients will use.
- Replace `QUICKTASK_TOKEN_SECRET` with a long random secret.
- Replace `QUICKTASK_BOOTSTRAP_SECRET` if you need first-device or emergency pairing without an already paired device.

Then run:

```powershell
docker compose build
docker compose up -d
docker compose ps
curl http://localhost:8080/health
```

Stop the service:

```powershell
docker compose down
```

## Data backup

Persistent data is stored under `sync-service/data` when using the provided
Compose file:

- `quicktask.sqlite` contains devices, tokens, copy items, image metadata, and
  latest clipboard records.
- `images/` contains uploaded image originals and thumbnails.

Back up the whole `data` directory while the service is stopped, or use a
filesystem snapshot that captures `quicktask.sqlite` and `images/` together.
