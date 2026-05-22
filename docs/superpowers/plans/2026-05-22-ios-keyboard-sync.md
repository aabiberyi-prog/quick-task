# QuickTask iOS Keyboard Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a NAS-backed QuickTask sync system plus iOS app and keyboard extension so iPhone users can insert QuickTask text and copy QuickTask images while typing in target apps.

**Architecture:** Use a Dockerized Node.js sync service on Synology NAS as the source of truth, exposed through Cloudflare Tunnel over HTTPS. Windows QuickTask syncs copy items and latest system clipboard to the service; the iOS host app manages pairing, items, devices, and cache; the iOS keyboard reads shared cache for fast text insertion and image clipboard writes.

**Tech Stack:** Existing Tauri 2 + React 19 + Ant Design desktop app, Node.js 22 + Fastify + SQLite + Sharp sync service, Docker/Compose on Synology Container Manager, Cloudflare Tunnel, SwiftUI iOS host app, UIKit keyboard extension, App Groups for iOS shared cache.

---

## Scope Check

This feature spans four subsystems: NAS sync service, Windows desktop integration, iOS host app, and iOS keyboard extension. Execute the plan by phase and commit each task separately. Do not mix backend, desktop, and iOS changes in one commit unless the task explicitly says so.

The current phase remains planning only. Implementation begins only after the user explicitly chooses an execution mode.

## File Structure Map

All paths are relative to `\\192.168.1.80\work\Desktop Task List\quick-task`.

### New Sync Service

- Create `sync-service/package.json`: service dependencies and scripts.
- Create `sync-service/src/config.js`: environment parsing and upload limits.
- Create `sync-service/src/server.js`: Fastify app factory and route registration.
- Create `sync-service/src/index.js`: production entry point.
- Create `sync-service/src/db.js`: SQLite connection, migrations, query helpers.
- Create `sync-service/src/migrations/001_init.sql`: schema for devices, pair codes, copy items, images, latest clipboard, change log.
- Create `sync-service/src/auth.js`: token creation, hashing, request authentication.
- Create `sync-service/src/storage.js`: image path, write, read, thumbnail functions.
- Create `sync-service/src/routes/pairing.js`: pairing-code and device-pair endpoints.
- Create `sync-service/src/routes/devices.js`: device list and revoke endpoints.
- Create `sync-service/src/routes/copy-items.js`: copy item CRUD, search, reorder, change feed.
- Create `sync-service/src/routes/images.js`: image upload and download endpoints.
- Create `sync-service/src/routes/clipboard.js`: latest clipboard read/write endpoints.
- Create `sync-service/test/helpers.js`: temporary app/database helpers.
- Create `sync-service/test/pairing.test.js`: pairing and auth tests.
- Create `sync-service/test/copy-items.test.js`: CRUD, search, conflict behavior tests.
- Create `sync-service/test/images.test.js`: upload limit and download tests.
- Create `sync-service/test/clipboard.test.js`: latest clipboard tests.
- Create `sync-service/Dockerfile`: production image.
- Create `sync-service/compose.yaml`: NAS service deployment.
- Create `sync-service/README.md`: NAS and Cloudflare deployment guide.

### Desktop QuickTask Changes

- Modify `package.json`: add any desktop test script needed for sync domain tests.
- Modify `src/renderer/tauri-api.js`: add `syncApi` wrapper for new Tauri commands.
- Modify `src/renderer/App.jsx`: wire sync state, settings entry, device list, and copy item sync hooks.
- Create `src/renderer/domain/sync.js`: pure sync merge, cursor, and last-write-wins helpers.
- Create `src/renderer/domain/sync.test.mjs`: sync domain tests.
- Create `src/renderer/components/SyncSettings.jsx`: pairing, endpoint, auto-sync switch, manual clipboard sync.
- Create `src/renderer/components/DeviceList.jsx`: bound device list and unbind buttons.
- Create `src/renderer/components/SyncStatus.jsx`: last sync time and error display.
- Modify `src-tauri/src/lib.rs`: sync settings persistence, HTTP client commands, clipboard read/sync commands.
- Modify `src-tauri/Cargo.toml`: add HTTP/TLS and serialization dependencies if missing.
- Modify `src-tauri/capabilities/default.json`: allow clipboard read permissions and required network/shell permissions already used by Tauri.

### iOS Project

- Create `ios/QuickTaskIOS/QuickTaskIOS.xcodeproj`: Xcode project with host app and keyboard extension targets.
- Create `ios/QuickTaskIOS/Shared/Models.swift`: `Device`, `CopyItem`, `CopyImage`, `LatestClipboard`.
- Create `ios/QuickTaskIOS/Shared/APIClient.swift`: authenticated HTTPS client.
- Create `ios/QuickTaskIOS/Shared/AppGroupStore.swift`: shared cache read/write.
- Create `ios/QuickTaskIOS/Shared/ImageCache.swift`: image cache paths and eviction.
- Create `ios/QuickTaskIOS/QuickTaskApp/QuickTaskApp.swift`: host app entry point.
- Create `ios/QuickTaskIOS/QuickTaskApp/PairingView.swift`: pairing code flow.
- Create `ios/QuickTaskIOS/QuickTaskApp/CopyItemsView.swift`: list and search.
- Create `ios/QuickTaskIOS/QuickTaskApp/CopyItemEditorView.swift`: add/edit items and images.
- Create `ios/QuickTaskIOS/QuickTaskApp/DevicesView.swift`: device list and unbind.
- Create `ios/QuickTaskIOS/QuickTaskApp/SettingsView.swift`: keyboard enablement and sync status.
- Create `ios/QuickTaskIOS/QuickTaskKeyboard/KeyboardViewController.swift`: keyboard extension root.
- Create `ios/QuickTaskIOS/QuickTaskKeyboard/KeyboardDataSource.swift`: cached list/search logic.
- Create `ios/QuickTaskIOS/QuickTaskKeyboard/KeyboardClipboard.swift`: text insertion and image clipboard writes.
- Create `ios/QuickTaskIOS/QuickTaskIOSTests/APIClientTests.swift`: API request construction tests.
- Create `ios/QuickTaskIOS/QuickTaskIOSTests/AppGroupStoreTests.swift`: cache encoding/decoding tests.
- Create `ios/QuickTaskIOS/QuickTaskKeyboardTests/KeyboardDataSourceTests.swift`: search and offline behavior tests.

### Docs and Deployment

- Create `docs/sync-api.md`: API contract.
- Create `docs/nas-deploy.md`: Synology Docker and Cloudflare Tunnel setup.
- Create `docs/ios-setup.md`: iOS app, keyboard, and TestFlight setup.
- Create `docs/privacy-and-limits.md`: plaintext storage, full-access keyboard, image paste limitations.

## Task 1: Sync Service Scaffold and Health Check

**Files:**
- Create: `sync-service/package.json`
- Create: `sync-service/src/config.js`
- Create: `sync-service/src/server.js`
- Create: `sync-service/src/index.js`
- Create: `sync-service/test/health.test.js`

- [ ] **Step 1: Write the failing health test**

Create `sync-service/test/health.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

test('GET /health returns ok', async () => {
  const app = await buildServer({
    databasePath: ':memory:',
    imageRoot: new URL('./tmp-images/', import.meta.url).pathname,
    tokenSecret: 'test-secret',
    publicBaseUrl: 'https://quicktask.example.com',
  });

  const response = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { ok: true });
  await app.close();
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "GET /health"
```

Expected: failure because `sync-service/package.json` and `src/server.js` do not exist yet.

- [ ] **Step 3: Add the service package and minimal app**

Create `sync-service/package.json`:

```json
{
  "name": "quicktask-sync-service",
  "version": "0.1.0",
  "type": "module",
  "private": true,
  "scripts": {
    "dev": "node --watch src/index.js",
    "start": "node src/index.js",
    "test": "node --test \"test/*.test.js\""
  },
  "dependencies": {
    "@fastify/multipart": "^9.0.0",
    "better-sqlite3": "^11.8.1",
    "fastify": "^5.2.1",
    "nanoid": "^5.0.9",
    "sharp": "^0.33.5",
    "zod": "^3.24.1"
  }
}
```

Create `sync-service/src/config.js`:

```js
import { z } from 'zod';

const envSchema = z.object({
  QUICKTASK_DATABASE_PATH: z.string().default('/data/quicktask.sqlite'),
  QUICKTASK_IMAGE_ROOT: z.string().default('/data/images'),
  QUICKTASK_TOKEN_SECRET: z.string().min(16),
  QUICKTASK_PUBLIC_BASE_URL: z.string().url(),
  QUICKTASK_PORT: z.coerce.number().int().positive().default(8080),
});

export function loadConfig(env = process.env) {
  const parsed = envSchema.parse(env);
  return {
    databasePath: parsed.QUICKTASK_DATABASE_PATH,
    imageRoot: parsed.QUICKTASK_IMAGE_ROOT,
    tokenSecret: parsed.QUICKTASK_TOKEN_SECRET,
    publicBaseUrl: parsed.QUICKTASK_PUBLIC_BASE_URL,
    port: parsed.QUICKTASK_PORT,
    maxImageBytes: 10 * 1024 * 1024,
    maxImagesPerItem: 20,
  };
}
```

Create `sync-service/src/server.js`:

```js
import Fastify from 'fastify';

export async function buildServer(config) {
  const app = Fastify({ logger: false });
  app.decorate('config', config);

  app.get('/health', async () => ({ ok: true }));

  return app;
}
```

Create `sync-service/src/index.js`:

```js
import { loadConfig } from './config.js';
import { buildServer } from './server.js';

const config = loadConfig();
const app = await buildServer(config);

await app.listen({ host: '0.0.0.0', port: config.port });
```

- [ ] **Step 4: Install dependencies and run the test**

Run:

```powershell
cd sync-service
npm install
npm test -- --test-name-pattern "GET /health"
```

Expected: `1` health test passes.

- [ ] **Step 5: Commit**

```powershell
git add sync-service/package.json sync-service/package-lock.json sync-service/src sync-service/test/health.test.js
git commit -m "feat(sync): scaffold sync service"
```

## Task 2: Database Schema, Pairing, and Device Auth

**Files:**
- Create: `sync-service/src/db.js`
- Create: `sync-service/src/migrations/001_init.sql`
- Create: `sync-service/src/auth.js`
- Create: `sync-service/src/routes/pairing.js`
- Create: `sync-service/src/routes/devices.js`
- Create: `sync-service/test/helpers.js`
- Create: `sync-service/test/pairing.test.js`
- Modify: `sync-service/src/server.js`

- [ ] **Step 1: Write pairing tests**

Create `sync-service/test/pairing.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers.js';

test('pairing code can be exchanged once for a device token', async () => {
  const { app, authHeaders, close } = await createTestApp();

  const codeResponse = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
  });
  assert.equal(codeResponse.statusCode, 201);
  const { code } = codeResponse.json();

  const pairResponse = await app.inject({
    method: 'POST',
    url: '/devices/pair',
    payload: { code, deviceName: 'iPhone', platform: 'ios_app' },
  });
  assert.equal(pairResponse.statusCode, 201);
  assert.match(pairResponse.json().token, /^qt_/);

  const secondPair = await app.inject({
    method: 'POST',
    url: '/devices/pair',
    payload: { code, deviceName: 'iPhone duplicate', platform: 'ios_app' },
  });
  assert.equal(secondPair.statusCode, 410);

  const listResponse = await app.inject({
    method: 'GET',
    url: '/devices',
    headers: authHeaders(pairResponse.json().token),
  });
  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.json().devices.length, 1);

  await close();
});

test('revoked device token is rejected', async () => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  const { token, deviceId } = await pairDevice('iPhone', 'ios_app');

  const revoke = await app.inject({
    method: 'DELETE',
    url: `/devices/${deviceId}`,
    headers: authHeaders(token),
  });
  assert.equal(revoke.statusCode, 204);

  const denied = await app.inject({
    method: 'GET',
    url: '/devices',
    headers: authHeaders(token),
  });
  assert.equal(denied.statusCode, 401);

  await close();
});
```

- [ ] **Step 2: Run tests and confirm they fail**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "pairing"
```

Expected: failure because database, routes, and helpers do not exist.

- [ ] **Step 3: Add schema**

Create `sync-service/src/migrations/001_init.sql`:

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('windows', 'ios_app', 'ios_keyboard')),
  token_hash TEXT NOT NULL UNIQUE,
  paired_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  created_by_device_name TEXT NOT NULL,
  created_by_platform TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS copy_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  order_value INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS copy_images (
  id TEXT PRIMARY KEY,
  copy_item_id TEXT NOT NULL REFERENCES copy_items(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  sha256 TEXT,
  storage_path TEXT NOT NULL,
  thumbnail_path TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS latest_clipboard (
  id TEXT PRIMARY KEY CHECK (id = 'shared'),
  source_device_id TEXT NOT NULL REFERENCES devices(id),
  kind TEXT NOT NULL CHECK (kind IN ('text', 'image')),
  text TEXT,
  image_id TEXT REFERENCES copy_images(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  changed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_copy_items_updated_at ON copy_items(updated_at);
CREATE INDEX IF NOT EXISTS idx_copy_items_search ON copy_items(title, text);
CREATE INDEX IF NOT EXISTS idx_copy_images_item ON copy_images(copy_item_id);
CREATE INDEX IF NOT EXISTS idx_changes_changed_at ON changes(changed_at);
```

- [ ] **Step 4: Implement DB, auth, routes, and helpers**

Use these exact public functions so later tasks can depend on them:

```js
// sync-service/src/db.js
export function openDatabase(databasePath) {}
export function migrate(db) {}
export function nowIso() {}

// sync-service/src/auth.js
export function createToken() {}
export function hashToken(token, secret) {}
export async function authenticate(request, reply) {}

// sync-service/src/routes/pairing.js
export async function registerPairingRoutes(app) {}

// sync-service/src/routes/devices.js
export async function registerDeviceRoutes(app) {}
```

Implementation rules:

- Pairing code length is 8 characters, uppercase letters and digits.
- Pairing code expires after 10 minutes.
- Pairing code can be used once.
- Token format is `qt_` plus at least 32 random URL-safe characters.
- `Authorization: Bearer <token>` is required for authenticated routes.
- Revoked devices return `401`.
- Successful authenticated requests update `devices.last_seen_at`.

- [ ] **Step 5: Register routes in `sync-service/src/server.js`**

Update `buildServer` so it opens the database, decorates `app.db`, decorates `app.authenticate`, registers pairing and device routes, and closes the DB when Fastify closes.

- [ ] **Step 6: Run tests**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "pairing"
```

Expected: pairing tests pass.

- [ ] **Step 7: Commit**

```powershell
git add sync-service/src sync-service/test
git commit -m "feat(sync): add pairing and device auth"
```

## Task 3: Copy Item CRUD, Search, Reorder, and Change Feed

**Files:**
- Create: `sync-service/src/routes/copy-items.js`
- Create: `sync-service/test/copy-items.test.js`
- Modify: `sync-service/src/server.js`

- [ ] **Step 1: Write copy item tests**

Create `sync-service/test/copy-items.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers.js';

test('copy items can be created, searched, updated, reordered, and soft deleted', async () => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '售后话术', text: '请提供订单号', order: 10 },
  });
  assert.equal(created.statusCode, 201);
  const item = created.json();
  assert.equal(item.title, '售后话术');

  const search = await app.inject({ method: 'GET', url: '/copy-items/search?q=订单', headers });
  assert.equal(search.statusCode, 200);
  assert.equal(search.json().items[0].id, item.id);

  const patched = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${item.id}`,
    headers,
    payload: { title: '售后话术更新', text: '请提供订单号和手机号' },
  });
  assert.equal(patched.statusCode, 200);
  assert.equal(patched.json().title, '售后话术更新');

  const reorder = await app.inject({
    method: 'POST',
    url: '/copy-items/reorder',
    headers,
    payload: { ids: [item.id] },
  });
  assert.equal(reorder.statusCode, 204);

  const deleted = await app.inject({ method: 'DELETE', url: `/copy-items/${item.id}`, headers });
  assert.equal(deleted.statusCode, 204);

  const list = await app.inject({ method: 'GET', url: '/copy-items', headers });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().items.length, 0);

  await close();
});

test('last write wins by server accepted updatedAt', async () => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '价格', text: '当前价格以页面为准', order: 0 },
  });
  const id = created.json().id;

  const first = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${id}`,
    headers,
    payload: { title: '价格 A', text: 'A' },
  });
  const second = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${id}`,
    headers,
    payload: { title: '价格 B', text: 'B' },
  });

  assert.notEqual(first.json().updatedAt, second.json().updatedAt);
  assert.equal(second.json().title, '价格 B');
  await close();
});
```

- [ ] **Step 2: Run tests and confirm they fail**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "copy items"
```

Expected: failure because `/copy-items` routes do not exist.

- [ ] **Step 3: Implement copy item routes**

Implement these route behaviors in `sync-service/src/routes/copy-items.js`:

- `GET /copy-items`: returns `{ items, nextCursor }`; excludes `deleted_at IS NOT NULL`.
- `GET /copy-items/search?q=`: searches `title` and `text` with `LIKE`, returns max 50 results.
- `POST /copy-items`: requires non-empty trimmed `title`, accepts `text`, `order`, creates `id`, timestamps, and change row.
- `PATCH /copy-items/:id`: applies `title` and `text`, updates `updated_at`, creates change row.
- `DELETE /copy-items/:id`: sets `deleted_at` and `updated_at`, creates change row.
- `POST /copy-items/reorder`: accepts exact current item id set and updates `order_value`.
- `GET /sync/changes?since=`: returns changes newer than `since`, ordered by `id`.

Response field names use camelCase:

```js
{
  id,
  title,
  text,
  order,
  images,
  createdAt,
  updatedAt,
  deletedAt,
  lastUsedAt
}
```

- [ ] **Step 4: Register routes and run tests**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "copy items"
```

Expected: copy item tests pass.

- [ ] **Step 5: Commit**

```powershell
git add sync-service/src sync-service/test/copy-items.test.js
git commit -m "feat(sync): add copy item api"
```

## Task 4: Image Upload, Download, and Latest Clipboard API

**Files:**
- Create: `sync-service/src/storage.js`
- Create: `sync-service/src/routes/images.js`
- Create: `sync-service/src/routes/clipboard.js`
- Create: `sync-service/test/images.test.js`
- Create: `sync-service/test/clipboard.test.js`
- Modify: `sync-service/src/server.js`

- [ ] **Step 1: Write image and clipboard tests**

Create `sync-service/test/clipboard.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers.js';

test('latest clipboard stores only the latest text value', async () => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const first = await app.inject({
    method: 'PUT',
    url: '/clipboard/latest',
    headers,
    payload: { kind: 'text', text: '第一条' },
  });
  assert.equal(first.statusCode, 200);

  const second = await app.inject({
    method: 'PUT',
    url: '/clipboard/latest',
    headers,
    payload: { kind: 'text', text: '第二条' },
  });
  assert.equal(second.statusCode, 200);

  const latest = await app.inject({ method: 'GET', url: '/clipboard/latest', headers });
  assert.equal(latest.statusCode, 200);
  assert.equal(latest.json().text, '第二条');
  await close();
});
```

Create `sync-service/test/images.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, tinyPngBuffer } from './helpers.js';

test('image upload rejects files over the configured size limit', async () => {
  const { app, pairDevice, authHeaders, close } = await createTestApp({ maxImageBytes: 4 });
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '图片', text: '', order: 0 },
  });
  const itemId = itemResponse.json().id;

  const response = await app.inject({
    method: 'POST',
    url: `/copy-items/${itemId}/images`,
    headers: { ...headers, 'content-type': 'application/json' },
    payload: {
      fileName: 'too-large.png',
      mimeType: 'image/png',
      dataBase64: tinyPngBuffer().toString('base64'),
    },
  });

  assert.equal(response.statusCode, 413);
  await close();
});
```

- [ ] **Step 2: Run tests and confirm they fail**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "clipboard|image"
```

Expected: failure because image and clipboard routes do not exist.

- [ ] **Step 3: Implement storage and routes**

Implement these exported functions in `sync-service/src/storage.js`:

```js
export function sanitizeFileName(fileName) {}
export function imageExtensionForMime(mimeType) {}
export async function writeImageFile({ imageRoot, itemId, imageId, mimeType, bytes }) {}
export async function writeThumbnail({ imageRoot, imageId, bytes }) {}
export async function readStoredFile(imageRoot, relativePath) {}
```

Rules:

- Allowed MIME types: `image/png`, `image/jpeg`, `image/jpg`, `image/webp`, `image/gif`.
- Reject unsupported MIME type with `415`.
- Reject bytes over `config.maxImageBytes` with `413`.
- Store images under `copy-assets/<copyItemId>/<imageId>.<ext>`.
- Store thumbnails under `thumbnails/<imageId>.webp`.
- Thumbnail maximum side length is `320`.

Implement clipboard routes:

- `GET /clipboard/latest`: returns `404` if empty; otherwise returns latest shared value.
- `PUT /clipboard/latest`: accepts `{ kind: 'text', text }` or `{ kind: 'image', imageId }`.

- [ ] **Step 4: Run tests**

Run:

```powershell
cd sync-service
npm test -- --test-name-pattern "clipboard|image"
```

Expected: image and clipboard tests pass.

- [ ] **Step 5: Commit**

```powershell
git add sync-service/src sync-service/test
git commit -m "feat(sync): add image and clipboard api"
```

## Task 5: Docker, NAS Deployment, and API Contract Docs

**Files:**
- Create: `sync-service/Dockerfile`
- Create: `sync-service/compose.yaml`
- Create: `sync-service/README.md`
- Create: `docs/sync-api.md`
- Create: `docs/nas-deploy.md`
- Create: `docs/privacy-and-limits.md`

- [ ] **Step 1: Add Dockerfile**

Create `sync-service/Dockerfile`:

```dockerfile
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY src ./src
EXPOSE 8080
CMD ["node", "src/index.js"]
```

- [ ] **Step 2: Add Compose file**

Create `sync-service/compose.yaml`:

```yaml
services:
  quicktask-sync:
    build: .
    container_name: quicktask-sync
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      QUICKTASK_DATABASE_PATH: /data/quicktask.sqlite
      QUICKTASK_IMAGE_ROOT: /data/images
      QUICKTASK_PUBLIC_BASE_URL: https://quicktask.example.com
      QUICKTASK_TOKEN_SECRET: change-this-to-a-64-character-random-secret
      QUICKTASK_PORT: 8080
    volumes:
      - ./data:/data
```

- [ ] **Step 3: Document API and deployment**

Create `docs/sync-api.md` with these sections:

- Authentication header: `Authorization: Bearer <device-token>`.
- Pairing endpoints.
- Device endpoints.
- Copy item endpoints.
- Image endpoints.
- Latest clipboard endpoints.
- Error codes: `400`, `401`, `404`, `410`, `413`, `415`.

Create `docs/nas-deploy.md` with these verified command shapes:

```powershell
cd sync-service
docker compose build
docker compose up -d
docker compose ps
```

Document that Cloudflare Tunnel maps the public hostname to `http://quicktask-sync:8080` when run in the same Docker network, or to `http://<nas-lan-ip>:8080` when tunnel runs separately.

Create `docs/privacy-and-limits.md` with these explicit warnings:

- Server stores text and images in plaintext.
- iOS keyboard full access is required for network sync.
- Images are copied to iOS clipboard; users still paste/send in target apps.
- Automatic Windows clipboard sync is default-on and can be disabled.

- [ ] **Step 4: Build and test Docker image**

Run:

```powershell
cd sync-service
docker compose build
docker compose up -d
curl http://localhost:8080/health
docker compose down
```

Expected: `curl` returns `{"ok":true}`.

- [ ] **Step 5: Commit**

```powershell
git add sync-service/Dockerfile sync-service/compose.yaml sync-service/README.md docs/sync-api.md docs/nas-deploy.md docs/privacy-and-limits.md
git commit -m "docs(sync): add nas deployment guide"
```

## Task 6: Desktop Sync Domain and Tauri API Boundary

**Files:**
- Create: `src/renderer/domain/sync.js`
- Create: `src/renderer/domain/sync.test.mjs`
- Modify: `src/renderer/tauri-api.js`
- Modify: `package.json`

- [ ] **Step 1: Write sync domain tests**

Create `src/renderer/domain/sync.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCopyItems, shouldUploadClipboard } from './sync.js';

test('mergeCopyItems keeps last-write-wins item by updatedAt', () => {
  const local = [{ id: 'copy-1', title: '本地', updatedAt: '2026-05-22T01:00:00.000Z' }];
  const remote = [{ id: 'copy-1', title: '远端', updatedAt: '2026-05-22T02:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), remote);
});

test('shouldUploadClipboard skips duplicate fingerprint', () => {
  assert.equal(
    shouldUploadClipboard({ kind: 'text', text: 'abc' }, 'text:abc'),
    false,
  );
  assert.equal(
    shouldUploadClipboard({ kind: 'text', text: 'def' }, 'text:abc'),
    true,
  );
});
```

- [ ] **Step 2: Run test and confirm it fails**

Run:

```powershell
npm test -- --test-name-pattern "mergeCopyItems|shouldUploadClipboard"
```

Expected: failure because `sync.js` does not exist.

- [ ] **Step 3: Implement pure sync helpers**

Create `src/renderer/domain/sync.js`:

```js
export function mergeCopyItems(localItems, remoteItems) {
  const byId = new Map();
  for (const item of localItems) byId.set(item.id, item);
  for (const item of remoteItems) {
    const current = byId.get(item.id);
    if (!current || String(item.updatedAt) >= String(current.updatedAt)) {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()]
    .filter((item) => !item.deletedAt)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function clipboardFingerprint(value) {
  if (!value) return '';
  if (value.kind === 'text') return `text:${value.text ?? ''}`;
  return `image:${value.sha256 ?? value.imageId ?? ''}`;
}

export function shouldUploadClipboard(value, lastFingerprint) {
  return clipboardFingerprint(value) !== lastFingerprint;
}
```

- [ ] **Step 4: Add renderer API wrapper**

Modify `src/renderer/tauri-api.js` and add:

```js
export const syncApi = {
  getSettings: () => invoke('get_sync_settings'),
  setSettings: (patch) => invoke('set_sync_settings', { patch }),
  createPairingCode: () => invoke('create_pairing_code'),
  pairDevice: (input) => invoke('pair_device', { input }),
  listDevices: () => invoke('list_sync_devices'),
  unbindDevice: (id) => invoke('unbind_sync_device', { id }),
  syncNow: () => invoke('sync_now'),
  syncCurrentClipboard: () => invoke('sync_current_clipboard'),
};
```

- [ ] **Step 5: Run tests**

Run:

```powershell
npm test -- --test-name-pattern "mergeCopyItems|shouldUploadClipboard"
```

Expected: sync domain tests pass.

- [ ] **Step 6: Commit**

```powershell
git add package.json src/renderer/tauri-api.js src/renderer/domain/sync.js src/renderer/domain/sync.test.mjs
git commit -m "feat(desktop): add sync domain boundary"
```

## Task 7: Desktop Sync Settings, Pairing, and Device List UI

**Files:**
- Create: `src/renderer/components/SyncSettings.jsx`
- Create: `src/renderer/components/DeviceList.jsx`
- Create: `src/renderer/components/SyncStatus.jsx`
- Modify: `src/renderer/App.jsx`
- Modify: `src/renderer/App.css`

- [ ] **Step 1: Add UI components**

Create `src/renderer/components/SyncStatus.jsx`:

```jsx
import { Flex, Tag, Typography } from 'antd';

const { Text } = Typography;

function SyncStatus({ status }) {
  const color = status?.connected ? 'success' : 'warning';
  const label = status?.connected ? '已连接' : '未连接';
  return (
    <Flex justify="space-between" align="center" className="sync-status">
      <Text>同步状态</Text>
      <Tag color={color}>{label}</Tag>
    </Flex>
  );
}

export default SyncStatus;
```

Create `src/renderer/components/DeviceList.jsx`:

```jsx
import { Button, Empty, List, Typography } from 'antd';

const { Text } = Typography;

function DeviceList({ devices, onUnbind }) {
  if (!devices.length) return <Empty description="暂无已绑定设备" />;
  return (
    <List
      size="small"
      dataSource={devices}
      renderItem={(device) => (
        <List.Item
          actions={[
            <Button danger size="small" key="unbind" onClick={() => onUnbind(device.id)}>
              解绑
            </Button>,
          ]}
        >
          <List.Item.Meta
            title={<Text>{device.name}</Text>}
            description={`${device.platform} · ${device.lastSeenAt || '未同步'}`}
          />
        </List.Item>
      )}
    />
  );
}

export default DeviceList;
```

Create `src/renderer/components/SyncSettings.jsx` with props:

```jsx
function SyncSettings({
  settings,
  status,
  devices,
  onPatchSettings,
  onPair,
  onSyncNow,
  onSyncClipboard,
  onUnbindDevice,
}) {}
```

The component must render:

- Server URL input.
- Auto clipboard sync switch, default on.
- Pair button.
- Sync now button.
- Sync current clipboard button.
- `SyncStatus`.
- `DeviceList`.

- [ ] **Step 2: Wire into `App.jsx`**

Add sync state:

```jsx
const [syncSettings, setSyncSettings] = useState({ serverUrl: '', autoClipboardSync: true });
const [syncStatus, setSyncStatus] = useState({ connected: false, lastSyncAt: '' });
const [syncDevices, setSyncDevices] = useState([]);
```

Add handlers that call `syncApi` methods from Task 6 and show Ant Design messages on failure.

- [ ] **Step 3: Add CSS**

Add compact styles to `src/renderer/App.css`:

```css
.sync-status {
  min-height: 28px;
  padding: 4px 0;
}

.sync-settings {
  min-height: 0;
}

.sync-settings .ant-list-item {
  padding: 6px 0;
}
```

- [ ] **Step 4: Run desktop tests**

Run:

```powershell
npm test
```

Expected: existing renderer domain tests pass.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/App.jsx src/renderer/App.css src/renderer/components/SyncSettings.jsx src/renderer/components/DeviceList.jsx src/renderer/components/SyncStatus.jsx
git commit -m "feat(desktop): add sync settings ui"
```

## Task 8: Desktop Tauri Commands for Sync and Clipboard Upload

**Files:**
- Modify: `src-tauri/src/lib.rs`
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/capabilities/default.json`

- [ ] **Step 1: Add Rust command contract**

Add serializable types in `src-tauri/src/lib.rs`:

```rust
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SyncSettings {
    server_url: String,
    device_token: Option<String>,
    auto_clipboard_sync: bool,
    last_sync_at: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairDeviceInput {
    server_url: String,
    code: String,
    device_name: String,
}
```

Add commands:

```rust
#[tauri::command]
fn get_sync_settings(app: tauri::AppHandle) -> Result<SyncSettings, String> {}

#[tauri::command]
fn set_sync_settings(app: tauri::AppHandle, patch: serde_json::Value) -> Result<SyncSettings, String> {}

#[tauri::command]
async fn pair_device(app: tauri::AppHandle, input: PairDeviceInput) -> Result<SyncSettings, String> {}

#[tauri::command]
async fn list_sync_devices(app: tauri::AppHandle) -> Result<Vec<serde_json::Value>, String> {}

#[tauri::command]
async fn unbind_sync_device(app: tauri::AppHandle, id: String) -> Result<(), String> {}

#[tauri::command]
async fn sync_now(app: tauri::AppHandle) -> Result<(), String> {}

#[tauri::command]
async fn sync_current_clipboard(app: tauri::AppHandle) -> Result<(), String> {}
```

- [ ] **Step 2: Persist sync settings**

Store settings next to existing app data files, using a separate `sync-settings.json` file with this shape:

```json
{
  "serverUrl": "https://quicktask.example.com",
  "deviceToken": "qt_example",
  "autoClipboardSync": true,
  "lastSyncAt": null
}
```

- [ ] **Step 3: Implement HTTP client calls**

Use one internal helper:

```rust
async fn sync_request(
    settings: &SyncSettings,
    method: &str,
    path: &str,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {}
```

Rules:

- Reject empty `server_url` before network calls.
- Add `Authorization: Bearer <token>` when `device_token` exists.
- Return a readable error for `401`, `404`, `410`, `413`, and `415`.
- Never log request bodies that contain clipboard content.

- [ ] **Step 4: Implement current clipboard sync**

`sync_current_clipboard` reads Windows clipboard:

- If text exists, upload `{ kind: "text", text }` to `/clipboard/latest`.
- If image exists and no text exists, upload the image as a server image and then upload `{ kind: "image", imageId }`.
- If neither text nor image exists, return `Ok(())`.

- [ ] **Step 5: Register commands and run Rust tests**

Run:

```powershell
cd src-tauri
cargo test
```

Expected: Rust tests pass.

- [ ] **Step 6: Commit**

```powershell
git add src-tauri/src/lib.rs src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/capabilities/default.json
git commit -m "feat(desktop): add sync tauri commands"
```

## Task 9: Desktop Copy Item Sync Loop

**Files:**
- Modify: `src-tauri/src/lib.rs`
- Modify: `src/renderer/App.jsx`
- Modify: `src/renderer/domain/sync.js`
- Modify: `src/renderer/domain/sync.test.mjs`

- [ ] **Step 1: Add sync merge tests for deleted items**

Append to `src/renderer/domain/sync.test.mjs`:

```js
test('mergeCopyItems removes remotely deleted items', () => {
  const local = [{ id: 'copy-1', title: '保留', updatedAt: '2026-05-22T01:00:00.000Z' }];
  const remote = [{ id: 'copy-1', title: '保留', updatedAt: '2026-05-22T02:00:00.000Z', deletedAt: '2026-05-22T02:00:00.000Z' }];

  assert.deepEqual(mergeCopyItems(local, remote), []);
});
```

- [ ] **Step 2: Run test**

Run:

```powershell
npm test -- --test-name-pattern "removes remotely deleted"
```

Expected: test passes if Task 6 already filtered `deletedAt`; otherwise fix `mergeCopyItems`.

- [ ] **Step 3: Implement sync_now behavior**

In Rust command `sync_now`:

- Load local copy items.
- Push local items whose `updatedAt` is newer than the stored sync cursor.
- Fetch `/sync/changes?since=<lastSyncAt>`.
- Fetch changed copy item details from `/copy-items`.
- Save merged local copy items.
- Update `lastSyncAt`.

In renderer `App.jsx`:

- Call `syncApi.syncNow()` after save/delete/reorder copy item when paired.
- Reload `copyApi.list()` after successful sync.
- Show non-blocking message on sync failure; local changes remain saved.

- [ ] **Step 4: Run checks**

Run:

```powershell
npm test
cd src-tauri
cargo test
```

Expected: renderer and Rust tests pass.

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/src/lib.rs src/renderer/App.jsx src/renderer/domain/sync.js src/renderer/domain/sync.test.mjs
git commit -m "feat(desktop): sync copy items"
```

## Task 10: iOS Project, Shared Models, API Client, and App Group Cache

**Files:**
- Create: `ios/QuickTaskIOS/QuickTaskIOS.xcodeproj`
- Create: `ios/QuickTaskIOS/Shared/Models.swift`
- Create: `ios/QuickTaskIOS/Shared/APIClient.swift`
- Create: `ios/QuickTaskIOS/Shared/AppGroupStore.swift`
- Create: `ios/QuickTaskIOS/Shared/ImageCache.swift`
- Create: `ios/QuickTaskIOS/QuickTaskIOSTests/AppGroupStoreTests.swift`
- Create: `ios/QuickTaskIOS/QuickTaskIOSTests/APIClientTests.swift`

- [ ] **Step 1: Create Xcode project**

On macOS with Xcode installed:

- Create iOS App target named `QuickTaskApp`.
- Create Keyboard Extension target named `QuickTaskKeyboard`.
- Create App Group entitlement shared by both targets: `group.com.local.quicktask`.
- Set minimum iOS version to the lowest version supported by the target devices used for testing.

- [ ] **Step 2: Add shared model definitions**

Create `ios/QuickTaskIOS/Shared/Models.swift`:

```swift
import Foundation

struct Device: Codable, Identifiable, Equatable {
    let id: String
    var name: String
    var platform: String
    var lastSeenAt: String?
}

struct CopyImage: Codable, Identifiable, Equatable {
    let id: String
    let copyItemId: String
    var fileName: String
    var mimeType: String
    var sizeBytes: Int
    var thumbnailPath: String?
}

struct CopyItem: Codable, Identifiable, Equatable {
    let id: String
    var title: String
    var text: String
    var order: Int
    var images: [CopyImage]
    var updatedAt: String
    var deletedAt: String?
    var lastUsedAt: String?
}

struct LatestClipboard: Codable, Equatable {
    var kind: String
    var text: String?
    var imageId: String?
    var updatedAt: String
}
```

- [ ] **Step 3: Add cache tests**

Create `ios/QuickTaskIOS/QuickTaskIOSTests/AppGroupStoreTests.swift`:

```swift
import XCTest
@testable import QuickTaskApp

final class AppGroupStoreTests: XCTestCase {
    func testCopyItemsRoundTrip() throws {
        let store = AppGroupStore(suiteName: "group.com.local.quicktask.tests")
        let items = [
            CopyItem(id: "copy-1", title: "售后", text: "请提供订单号", order: 0, images: [], updatedAt: "2026-05-22T00:00:00Z", deletedAt: nil, lastUsedAt: nil)
        ]

        try store.saveCopyItems(items)

        XCTAssertEqual(try store.loadCopyItems(), items)
    }
}
```

- [ ] **Step 4: Implement API client and cache**

Public API surface:

```swift
final class APIClient {
    init(baseURL: URL, token: String?)
    func pair(code: String, deviceName: String, platform: String) async throws -> String
    func listCopyItems() async throws -> [CopyItem]
    func searchCopyItems(query: String) async throws -> [CopyItem]
    func listDevices() async throws -> [Device]
    func unbindDevice(id: String) async throws
}

final class AppGroupStore {
    init(suiteName: String = "group.com.local.quicktask")
    func saveCopyItems(_ items: [CopyItem]) throws
    func loadCopyItems() throws -> [CopyItem]
    func saveLatestClipboard(_ clipboard: LatestClipboard) throws
    func loadLatestClipboard() throws -> LatestClipboard?
}
```

- [ ] **Step 5: Run iOS tests**

Run on macOS:

```bash
xcodebuild test -project ios/QuickTaskIOS/QuickTaskIOS.xcodeproj -scheme QuickTaskApp -destination 'platform=iOS Simulator,name=iPhone 16'
```

Expected: AppGroup store and API client tests pass.

- [ ] **Step 6: Commit**

```bash
git add ios/QuickTaskIOS
git commit -m "feat(ios): scaffold app and shared sync models"
```

## Task 11: iOS Host App Pairing, Copy Item Management, and Devices

**Files:**
- Create: `ios/QuickTaskIOS/QuickTaskApp/QuickTaskApp.swift`
- Create: `ios/QuickTaskIOS/QuickTaskApp/PairingView.swift`
- Create: `ios/QuickTaskIOS/QuickTaskApp/CopyItemsView.swift`
- Create: `ios/QuickTaskIOS/QuickTaskApp/CopyItemEditorView.swift`
- Create: `ios/QuickTaskIOS/QuickTaskApp/DevicesView.swift`
- Create: `ios/QuickTaskIOS/QuickTaskApp/SettingsView.swift`

- [ ] **Step 1: Implement app navigation**

Create `QuickTaskApp.swift` with a tab layout:

```swift
import SwiftUI

@main
struct QuickTaskIOSApp: App {
    var body: some Scene {
        WindowGroup {
            TabView {
                CopyItemsView()
                    .tabItem { Label("内容", systemImage: "doc.on.clipboard") }
                DevicesView()
                    .tabItem { Label("设备", systemImage: "iphone.and.arrow.forward") }
                SettingsView()
                    .tabItem { Label("设置", systemImage: "gearshape") }
            }
        }
    }
}
```

- [ ] **Step 2: Build pairing view**

`PairingView` must include:

- Server URL text field.
- Pairing code text field.
- Device name text field defaulting to iPhone name.
- Pair button.
- Error text for invalid server URL, empty code, or failed pairing.

- [ ] **Step 3: Build copy item list and editor**

`CopyItemsView` must include:

- Search field.
- List sorted by `order`.
- Title, text preview, and image count.
- Add button.

`CopyItemEditorView` must include:

- Required title field.
- Body text editor.
- Image picker.
- Save button.
- Delete button for existing item.
- Client-side image size check for 10 MB.
- Client-side image count check for 20 images.

- [ ] **Step 4: Build device and settings screens**

`DevicesView` must list devices and call `unbindDevice(id:)`.

`SettingsView` must show:

- Sync status.
- Last sync time.
- Keyboard setup instructions.
- Full access privacy note.
- Cache size and clear-cache action.

- [ ] **Step 5: Run iOS build**

Run on macOS:

```bash
xcodebuild build -project ios/QuickTaskIOS/QuickTaskIOS.xcodeproj -scheme QuickTaskApp -destination 'platform=iOS Simulator,name=iPhone 16'
```

Expected: build succeeds.

- [ ] **Step 6: Commit**

```bash
git add ios/QuickTaskIOS/QuickTaskApp ios/QuickTaskIOS/Shared
git commit -m "feat(ios): add host app sync screens"
```

## Task 12: iOS Keyboard Extension

**Files:**
- Create: `ios/QuickTaskIOS/QuickTaskKeyboard/KeyboardViewController.swift`
- Create: `ios/QuickTaskIOS/QuickTaskKeyboard/KeyboardDataSource.swift`
- Create: `ios/QuickTaskIOS/QuickTaskKeyboard/KeyboardClipboard.swift`
- Create: `ios/QuickTaskIOS/QuickTaskKeyboardTests/KeyboardDataSourceTests.swift`

- [ ] **Step 1: Write keyboard data source tests**

Create `KeyboardDataSourceTests.swift`:

```swift
import XCTest
@testable import QuickTaskKeyboard

final class KeyboardDataSourceTests: XCTestCase {
    func testSearchMatchesTitleAndTextOnly() {
        let items = [
            CopyItem(id: "1", title: "售后", text: "请提供订单号", order: 0, images: [], updatedAt: "2026-05-22T00:00:00Z", deletedAt: nil, lastUsedAt: nil),
            CopyItem(id: "2", title: "价格", text: "当前价格以页面为准", order: 1, images: [], updatedAt: "2026-05-22T00:00:00Z", deletedAt: nil, lastUsedAt: nil)
        ]
        let dataSource = KeyboardDataSource(items: items)

        XCTAssertEqual(dataSource.search("订单").map(\.id), ["1"])
    }
}
```

- [ ] **Step 2: Implement data source**

`KeyboardDataSource` rules:

- Load cached items from `AppGroupStore`.
- Filter out `deletedAt != nil`.
- Sort by `order`.
- Search only `title` and `text`.
- Limit default visible rows to the compact height budget chosen in UI testing.

- [ ] **Step 3: Implement keyboard UI**

`KeyboardViewController` must render:

- Search field.
- Current iPhone clipboard card.
- Compact result list.
- Text preview.
- Image count.
- Thumbnail row for selected item.

Text tap behavior:

```swift
textDocumentProxy.insertText(item.text)
```

Mixed text/image tap behavior:

- Insert `item.text`.
- Copy the first image to `UIPasteboard.general`.

- [ ] **Step 4: Implement image clipboard writes**

`KeyboardClipboard` must:

- Read cached image file path.
- Decode image as `UIImage`.
- Set `UIPasteboard.general.image`.
- Return a visible status message to the keyboard UI.

- [ ] **Step 5: Run keyboard tests and build**

Run on macOS:

```bash
xcodebuild test -project ios/QuickTaskIOS/QuickTaskIOS.xcodeproj -scheme QuickTaskKeyboard -destination 'platform=iOS Simulator,name=iPhone 16'
```

Expected: keyboard data source tests pass and keyboard target builds.

- [ ] **Step 6: Manual target app verification**

On iPhone:

- Enable QuickTask keyboard.
- Enable "Allow Full Access".
- Open WeChat chat input, select a text item, confirm text inserts.
- Open 1688 Merchant customer chat or upload field, select a text item, confirm text inserts.
- Open Pinduoduo Merchant customer chat or upload field, select a text item, confirm text inserts.
- Open Douyin Shop customer chat or upload field, select a text item, confirm text inserts.
- Select an image thumbnail, confirm iOS clipboard receives the image, then paste in each target app where the app accepts pasted images.

- [ ] **Step 7: Commit**

```bash
git add ios/QuickTaskIOS/QuickTaskKeyboard ios/QuickTaskIOS/QuickTaskKeyboardTests
git commit -m "feat(ios): add quicktask keyboard extension"
```

## Task 13: End-to-End Verification and Release Documentation

**Files:**
- Create: `docs/ios-setup.md`
- Modify: `docs/nas-deploy.md`
- Modify: `docs/privacy-and-limits.md`
- Modify: `README.md`

- [ ] **Step 1: Write iOS setup guide**

Create `docs/ios-setup.md` with:

- Apple Developer Program requirement.
- TestFlight or development install path.
- Keyboard enablement path in iOS Settings.
- Full access explanation.
- Pairing steps.
- Offline cache behavior.
- Image paste limitation.

- [ ] **Step 2: Add end-to-end test matrix**

Add this matrix to `docs/ios-setup.md`:

| App | Text insert | Image copied to clipboard | Manual paste/send | Notes |
| --- | --- | --- | --- | --- |
| WeChat | Required | Required | Required | Chat input first |
| 1688 Merchant | Required | Required | Required | Chat and upload form |
| Pinduoduo Merchant | Required | Required | Required | Chat and upload form |
| Douyin Shop | Required | Required | Required | Chat and upload form |

- [ ] **Step 3: Run full desktop and service checks**

Run:

```powershell
npm test
cd sync-service
npm test
docker compose build
docker compose up -d
curl http://localhost:8080/health
docker compose down
cd ..\src-tauri
cargo test
```

Expected:

- Renderer tests pass.
- Sync service tests pass.
- Docker health check returns `{"ok":true}`.
- Rust tests pass.

- [ ] **Step 4: Run iOS checks on macOS**

Run:

```bash
xcodebuild test -project ios/QuickTaskIOS/QuickTaskIOS.xcodeproj -scheme QuickTaskApp -destination 'platform=iOS Simulator,name=iPhone 16'
xcodebuild test -project ios/QuickTaskIOS/QuickTaskIOS.xcodeproj -scheme QuickTaskKeyboard -destination 'platform=iOS Simulator,name=iPhone 16'
```

Expected: both schemes pass.

- [ ] **Step 5: Commit release docs**

```bash
git add README.md docs/ios-setup.md docs/nas-deploy.md docs/privacy-and-limits.md
git commit -m "docs: add quicktask sync setup guides"
```

## Self-Review

Spec coverage:

- iOS app plus keyboard extension: covered by Tasks 10, 11, and 12.
- NAS Docker service and Cloudflare-compatible deployment: covered by Tasks 1 through 5.
- Windows QuickTask sync, device management, and clipboard sync: covered by Tasks 6 through 9.
- Pairing-code model without accounts: covered by Task 2.
- Copy items, images, search, latest clipboard, and last-write-wins: covered by Tasks 3 and 4.
- Offline iOS cache and compact keyboard behavior: covered by Tasks 10 and 12.
- Device list and unbind on desktop and iOS: covered by Tasks 7 and 11.
- Privacy and iOS limitations: covered by Tasks 5 and 13.

Known execution constraints:

- iOS build and keyboard verification require macOS with Xcode and an Apple Developer Program account for practical device testing.
- Current Windows workspace can implement and test the sync service and desktop phases, but not final iOS signing or real-device keyboard validation.
- Existing uncommitted work in the repository must be protected during execution; each task must stage only the files listed in that task.
