# iOS Setup

This guide covers installing the QuickTask iOS app and keyboard extension,
pairing them with the sync service, and validating the target apps.

## Requirements

- TestFlight and long-term stable physical-device distribution require an Apple
  Developer Program membership. Development installs require a usable signing
  configuration for the app and keyboard extension.
- A reachable QuickTask sync service with a public HTTPS base URL. For iOS,
  prefer a Cloudflare Tunnel or another trusted HTTPS endpoint instead of a
  plain HTTP LAN address.
- A paired Windows QuickTask or other trusted device that can create a pairing
  code.

## Install path

Use one of these paths:

- TestFlight: invite the device Apple ID, install TestFlight, then install the
  QuickTask build from the invitation.
- Development install: open `ios/QuickTaskIOS/QuickTaskIOS.xcodeproj` in Xcode,
  select a real iPhone, configure signing for the app and keyboard extension,
  then build and run the app.

## Enable the keyboard

On the iPhone:

1. Open iOS Settings.
2. Go to `General > Keyboard > Keyboards > Add New Keyboard`.
3. Select `QuickTaskKeyboard`.
4. Open `QuickTaskKeyboard` in the keyboard list.
5. Enable `Allow Full Access`.

Full access is required because iOS blocks third-party keyboards from network
access and shared container access without it. With full access enabled, the
keyboard can read the local QuickTask cache and sync status, and it can copy
images to the iOS clipboard. Treat the keyboard as trusted software: do not use
it with sync servers or devices you do not control.

## Pair the iOS app

1. Confirm the sync service is healthy:

   ```powershell
   curl https://<quicktask-public-host>/health
   ```

   Expected response:

   ```json
   {"ok":true}
   ```

2. In a paired QuickTask desktop client, create a pairing code.
3. Open the QuickTask iOS app.
4. Enter the public HTTPS sync service URL, the pairing code, and the iPhone
   device name.
5. Tap pair and wait for the first sync to finish.
6. Open the QuickTask keyboard in a target app and confirm cached copy items
   appear.

Pairing codes are short-lived and single-use. Create a new code if the first
one expires or was already used.

## Offline behavior

The iOS host app stores synced copy items in the shared App Group cache. The
keyboard reads from that cache, so previously synced text items remain
available when the phone is offline or the sync service is temporarily
unreachable.

The intended release cache policy is recent 200 text items plus recently used
images. Current code includes a `Shared/ImageCache` helper for recent 200 text
items, but the host app currently saves the full synced list for the keyboard.
Before release, verify the recent 200 strategy on macOS and a real iPhone, or
update this guide if the implementation remains full-list caching.

`AppGroupStore` supports a `latestClipboard` field, but the current iOS sync
flow is not wired to `/clipboard/latest`. Do not treat latest clipboard sync as
available on iOS until that integration is implemented and verified.

Offline edits or new server content are not visible to the keyboard until the
iOS app can reach the sync service and refresh the cache. Cached images are
limited by the local image cache and may be evicted by app cleanup.

## Image paste limitation

iOS keyboard extensions cannot directly send images into third-party apps.
QuickTask can copy the selected image to the iOS clipboard. The user must then
paste and send/upload the image manually in the target app.

For mixed text and image items, the keyboard inserts the text and copies the
first image to the clipboard. Verify the target app accepts pasted images in
the current input field before relying on this workflow.

## End-to-end test matrix

Each release should verify text insertion, image clipboard copy, and manual
paste/send in the target app surfaces listed below.

| App | Text insert | Image copied to clipboard | Manual paste/send | Notes |
| --- | --- | --- | --- | --- |
| 微信 (WeChat) | Required | Required | Required | Chat input first |
| 1688 商家版 (1688 Merchant) | Required | Required | Required | Chat and upload form |
| 拼多多商家版 (Pinduoduo Merchant) | Required | Required | Required | Chat and upload form |
| 抖店 (Douyin Shop) | Required | Required | Required | Chat and upload form |

## Final verification status

Last checked on 2026-05-25 in Windows PowerShell:

| Check | Result |
| --- | --- |
| `npm test` | Passed |
| `cd sync-service; npm test` | Passed |
| `cd src-tauri; cargo test` | Passed |
| `git diff --check` | Passed; Git printed CRLF working-copy warnings only |
| Docker Compose build/up and `curl http://localhost:8080/health` | Not verified; `where.exe docker` did not find Docker |
| Xcode iOS simulator tests | Not verified; `where.exe xcodebuild` did not find Xcode |
| Real-device keyboard, TestFlight, and target-app matrix | Not verified in this Windows environment |
