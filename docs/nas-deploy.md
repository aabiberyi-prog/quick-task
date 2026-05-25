# NAS Deployment

This guide deploys the sync service with Docker Compose on a NAS or another
always-on host.

## Prerequisites

- Docker with Compose support.
- A writable `sync-service/data` directory for the SQLite database and images.
- A public HTTPS hostname if iOS devices need to sync outside the LAN.

## Configure

Edit `sync-service/compose.yaml` before starting:

- Set `QUICKTASK_PUBLIC_BASE_URL` to the public HTTPS URL clients will use.
- Replace `QUICKTASK_TOKEN_SECRET` with a 64-character random secret.
- Keep `./data:/data` or replace it with a NAS volume path that is backed up.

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
