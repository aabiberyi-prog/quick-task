# Privacy and Limits

QuickTask sync is intended for personal or trusted-device use. Review these
limits before exposing the service outside a private network.

## Plaintext storage

The server stores text and images in plaintext:

- Copy item titles and text are stored in SQLite.
- Latest clipboard text is stored in SQLite.
- Image metadata is stored in SQLite.
- Uploaded image files and thumbnails are stored as regular files.

Use disk encryption, NAS access controls, backups with restricted access, and a
private deployment model if the synced content is sensitive.

## iOS keyboard full access

iOS keyboard full access is required for network sync. Without full access, the
keyboard extension cannot reach the sync service.

Full access also lets the keyboard use the shared App Group cache and write
images to the iOS clipboard. Enable it only for QuickTask builds and sync
servers you control. Apple treats full-access keyboards as higher-trust input
extensions, so avoid entering sensitive text with the QuickTask keyboard active
unless that risk is acceptable.

## Clipboard behavior

Images are copied to the iOS clipboard; users still paste/send in target apps.
The service and keyboard do not send content into third-party apps by
themselves.

The keyboard can insert text into the active field. It cannot directly send an
image message or submit an upload form in WeChat, 1688 Merchant, Pinduoduo
Merchant, Douyin Shop, or other third-party apps. After QuickTask copies an
image, the user must manually paste and send/upload it in the target app.

## Offline cache

The iOS app writes synced copy items into the shared App Group cache. The
keyboard reads that cache, so previously synced text items remain available
while offline.

The intended release cache policy is recent 200 text items plus recently used
images. Current code includes a `Shared/ImageCache` helper for recent 200 text
items, but the host app currently saves the full synced list for the keyboard.
Verify the recent 200 strategy on macOS and a real iPhone before release, or
document full-list caching as the shipped behavior.

`AppGroupStore` supports a `latestClipboard` field, but the current iOS sync
flow is not wired to `/clipboard/latest`. Do not assume latest clipboard data is
synced to iOS until that route is connected and verified.

The cache is not a conflict-free offline editing system. New server changes,
revocations, or image updates are visible on iOS only after the app reaches the
sync service again. Cached images may be removed by cache cleanup and should be
treated as local convenience copies, not the only backup.

## Windows automatic clipboard sync

Automatic Windows clipboard sync is default-on and can be disabled. Disable it
when sharing a Windows account, using sensitive applications, or working with
content that should not leave the local clipboard.

## Current limits

- Device tokens are bearer credentials; protect them like passwords.
- Uploaded images are limited to 10 MiB each.
- Each copy item can have up to 20 images.
- Supported image types are PNG, JPEG, WebP, and GIF.
- There is no server-side end-to-end encryption in this service.
- The iOS keyboard copies one selected image to the clipboard at a time; it does
  not batch-send multiple images into target apps.
