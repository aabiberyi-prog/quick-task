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

## Clipboard behavior

Images are copied to the iOS clipboard; users still paste/send in target apps.
The service and keyboard do not send content into third-party apps by
themselves.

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
