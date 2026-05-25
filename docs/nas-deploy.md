# NAS Deployment

This guide deploys the sync service with Docker Compose on a NAS or another
always-on host.

## Prerequisites

- Docker with Compose support.
- A writable `sync-service/data` directory for the SQLite database and images.
- A public HTTPS hostname if iOS devices need to sync outside the LAN.
- For iOS keyboard use, the public hostname must be the same HTTPS base URL
  configured in `QUICKTASK_PUBLIC_BASE_URL` and entered in the iOS app.

## Configure

Edit `sync-service/compose.yaml` before starting:

- Set `QUICKTASK_PUBLIC_BASE_URL` to the public HTTPS URL clients will use.
- Replace `QUICKTASK_TOKEN_SECRET` with a 64-character random secret.
- Replace `QUICKTASK_BOOTSTRAP_SECRET` with a random secret of at least 16
  characters if you need first-device or emergency pairing.
- Keep `./data:/data` or replace it with a NAS volume path that is backed up.

On Synology Container Manager, map `/data` to a persistent shared folder, for
example `/volume1/docker/quicktask-sync/data:/data`. Do not leave the database
or images inside an ephemeral container layer.

## Start

```powershell
cd sync-service
docker compose build
docker compose up -d
docker compose ps
```

Health check:

```powershell
curl http://localhost:8080/health
```

Expected response:

```json
{"ok":true}
```

Run this check on the NAS before pairing iOS devices. If you use Cloudflare
Tunnel, also check the public URL:

```powershell
curl https://<quicktask-public-host>/health
```

## Cloudflare Tunnel

If Cloudflare Tunnel runs in the same Docker network as the service, map the
public hostname to:

```text
http://quicktask-sync:8080
```

If the tunnel runs separately from this Compose project, map the public
hostname to the NAS LAN address:

```text
http://<nas-lan-ip>:8080
```

Use the same public hostname in `QUICKTASK_PUBLIC_BASE_URL`.

The iOS app and keyboard require this public HTTPS base URL for normal mobile
use. Pairing may work on a LAN HTTP URL during development, but it is not the
recommended release setup.

## Pairing readiness

Before installing or testing the iOS app:

- Confirm `curl https://<quicktask-public-host>/health` returns `{"ok":true}`.
- Confirm the Compose volume maps `/data` to a persistent NAS directory.
- Create a fresh pairing code from an already trusted QuickTask device.
- If no trusted device exists yet, create the first code with the bootstrap
  secret:

  ```powershell
  curl -X POST https://<quicktask-public-host>/pairing-codes `
    -H "content-type: application/json" `
    -H "x-quicktask-bootstrap-secret: <bootstrap-secret>" `
    -d "{\"deviceName\":\"Windows QuickTask\",\"platform\":\"windows\"}"
  ```

- Enter the exact HTTPS base URL and the pairing code in the iOS app.

Pairing codes expire and can be used once. Generate a new code for each iPhone
or failed/expired pairing attempt.

## Stop and update

```powershell
cd sync-service
docker compose down
docker compose build
docker compose up -d
```

## Backup

Back up `sync-service/data` as one unit. It contains both
`quicktask.sqlite` and the `images` directory; restoring only one of them can
leave image metadata and files out of sync.
