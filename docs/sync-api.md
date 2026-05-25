# Sync API Contract

Base URL is the configured sync service URL.

## Authentication

Authenticated endpoints require:

```http
Authorization: Bearer <device-token>
```

Device tokens are returned by `POST /devices/pair`. Pairing endpoints do not
all have an explicit authentication model: creating a pairing code requires an
already paired device token or the optional bootstrap secret, while exchanging a
code for a token remains unauthenticated because the code itself is the
short-lived credential.

Initial or emergency pairing-code creation can use:

```http
x-quicktask-bootstrap-secret: <QUICKTASK_BOOTSTRAP_SECRET>
```

## Health

### `GET /health`

Returns service health.

Response:

```json
{"ok":true}
```

## Pairing endpoints

### `POST /pairing-codes`

Creates a one-time pairing code.

Requires either `Authorization: Bearer <device-token>` or
`x-quicktask-bootstrap-secret` matching `QUICKTASK_BOOTSTRAP_SECRET`.

Request:

```json
{
  "deviceName": "Windows QuickTask",
  "platform": "windows"
}
```

`platform` must be one of `windows`, `ios_app`, or `ios_keyboard`.

Response `201`:

```json
{
  "code": "AB12CD34",
  "expiresAt": "2026-05-25T08:00:00.000Z"
}
```

## Device endpoints

### `POST /devices/pair`

Exchanges a pairing code for a device token.

Request:

```json
{
  "code": "AB12CD34",
  "deviceName": "iPhone",
  "platform": "ios_app"
}
```

Response `201`:

```json
{
  "deviceId": "device-id",
  "token": "qt_device-token"
}
```

### `GET /devices`

Lists active paired devices.

Response:

```json
{
  "devices": [
    {
      "id": "device-id",
      "name": "iPhone",
      "platform": "ios_app",
      "paired_at": "2026-05-25T08:00:00.000Z",
      "last_seen_at": "2026-05-25T08:05:00.000Z",
      "revoked_at": null
    }
  ]
}
```

### `DELETE /devices/:id`

Revokes a device token. Returns `204`.

## Copy item endpoints

### `GET /copy-items`

Lists non-deleted copy items in display order.

Response:

```json
{
  "items": [
    {
      "id": "item-id",
      "title": "Greeting",
      "text": "Hello",
      "order": 0,
      "images": [],
      "createdAt": "2026-05-25T08:00:00.000Z",
      "updatedAt": "2026-05-25T08:00:00.000Z",
      "deletedAt": null,
      "lastUsedAt": null
    }
  ],
  "nextCursor": null
}
```

### `GET /copy-items/search?q=<query>`

Searches title and text. Returns the same shape as `GET /copy-items`.

### `POST /copy-items`

Creates a copy item.

Request:

```json
{
  "title": "Greeting",
  "text": "Hello",
  "order": 0
}
```

Response `201`: copy item object.

### `PATCH /copy-items/:id`

Updates `title` and/or `text`.

Request:

```json
{
  "title": "Updated greeting",
  "text": "Hello again"
}
```

Response: copy item object.

### `DELETE /copy-items/:id`

Soft deletes a copy item. Returns `204`.

### `POST /copy-items/reorder`

Replaces display order for all active copy items.

Request:

```json
{
  "ids": ["first-id", "second-id"]
}
```

Returns `204`.

### `GET /sync/changes?since=<change-id>`

Returns copy item change records after an optional numeric change id.

Response:

```json
{
  "changes": [
    {
      "id": 1,
      "entityType": "copy_item",
      "entityId": "item-id",
      "action": "create",
      "changedAt": "2026-05-25T08:00:00.000Z"
    }
  ]
}
```

## Image endpoints

### `POST /copy-items/:id/images`

Uploads an image for a copy item.

Request:

```json
{
  "fileName": "image.png",
  "mimeType": "image/png",
  "dataBase64": "base64-encoded-bytes"
}
```

Supported MIME types are `image/png`, `image/jpeg`, `image/jpg`, `image/webp`,
and `image/gif`. Images are limited to 10 MiB and 20 images per copy item.

Response `201`:

```json
{
  "id": "image-id",
  "copyItemId": "item-id",
  "fileName": "image.png",
  "mimeType": "image/png",
  "sizeBytes": 1234,
  "width": 100,
  "height": 100,
  "sha256": "hex-digest",
  "storagePath": "copy-assets/item-id/image-id.png",
  "thumbnailPath": "thumbnails/image-id.webp",
  "createdAt": "2026-05-25T08:00:00.000Z"
}
```

### `GET /images/:id`

Downloads the original image bytes with the stored content type.

### `GET /images/:id/thumbnail`

Downloads the generated WebP thumbnail.

## Latest clipboard endpoints

### `GET /clipboard/latest`

Returns the latest shared clipboard value.

Response:

```json
{
  "id": "shared",
  "sourceDeviceId": "device-id",
  "kind": "text",
  "text": "Hello",
  "imageId": null,
  "updatedAt": "2026-05-25T08:00:00.000Z"
}
```

### `PUT /clipboard/latest`

Stores the latest shared clipboard value.

Text request:

```json
{
  "kind": "text",
  "text": "Hello"
}
```

Image request:

```json
{
  "kind": "image",
  "imageId": "image-id"
}
```

Response: latest clipboard object.

## Error codes

Responses use JSON bodies like `{"error":"message"}` unless the endpoint
returns `204`.

| Code | Meaning |
| --- | --- |
| `400` | Invalid or missing request fields. |
| `401` | Missing, malformed, invalid, or revoked device token. |
| `404` | Requested copy item, image, thumbnail, or clipboard value was not found. |
| `410` | Pairing code is expired or already used. |
| `413` | Uploaded image is larger than the configured limit. |
| `415` | Uploaded image MIME type is unsupported. |
