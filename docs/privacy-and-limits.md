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

The iOS app writes synced copy items and the latest shared clipboard value into
the shared App Group cache. The keyboard reads that cache, so previously synced
text items and the most recently cached shared clipboard text remain visible
while offline.

The host app saves the full synced copy-item list for the keyboard during a
full refresh. It also downloads each copy-item image into `Shared/ImageCache`
so the keyboard can copy images from the local App Group cache. Search results
do not replace the shared full-list cache.

The iOS app refreshes `/clipboard/latest` during full copy-item refreshes and
when Settings opens. A latest-clipboard refresh failure does not invalidate the
copy item cache.

The cache is not a conflict-free offline editing system. New server changes,
revocations, or image updates are visible on iOS only after the app reaches the
sync service again. If an image download fails, the text list remains usable,
but the keyboard may report that the image cache is missing for that image.
Cached images may be removed by cache cleanup and should be treated as local
convenience copies, not the only backup.

## Windows automatic clipboard sync

Automatic Windows clipboard sync is default-on and can be disabled. It currently
uploads text from the Windows clipboard to `/clipboard/latest`; it does not
upload desktop system clipboard images. Images are handled through copy item
image sync and the iOS keyboard image-copy flow. Disable automatic sync when
sharing a Windows account, using sensitive applications, or working with
content that should not leave the local clipboard.

Desktop copy-item sync uploads local copy-item images and preserves remote image
metadata during merge. It does not download missing remote image files back into
the desktop cache; desktop image copy still requires a local cached image file.

## Current limits

- Device tokens are bearer credentials; protect them like passwords.
- Uploaded images are limited to 10 MiB each.
- Each copy item can have up to 20 images.
- Supported image types are PNG, JPEG, WebP, and GIF.
- There is no server-side end-to-end encryption in this service.
- The iOS keyboard copies one selected image to the clipboard at a time; it does
  not batch-send multiple images into target apps.
