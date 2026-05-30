# iOS Signing

This guide covers the Apple Developer and GitHub Actions configuration needed
to produce a signed QuickTask iOS archive and IPA without a local Mac.

## Targets

QuickTask has two signed iOS targets:

- App: `QuickTaskApp`
- Keyboard extension: `QuickTaskKeyboard`

The app and keyboard extension must use separate bundle IDs and the same App
Group. Example identifiers:

| Setting | Example |
| --- | --- |
| `IOS_APP_BUNDLE_ID` | `com.example.quicktask` |
| `IOS_KEYBOARD_BUNDLE_ID` | `com.example.quicktask.keyboard` |
| `IOS_APP_GROUP` | `group.com.example.quicktask` |

Do not use the default local identifiers for distribution. Register unique
identifiers in the Apple Developer portal.

## Apple Developer setup

1. Create an App ID for the app bundle ID.
2. Create an App ID for the keyboard extension bundle ID.
3. Create an App Group.
4. Enable the App Groups capability on both App IDs and attach the same App
   Group to both.
5. Create the certificate and provisioning profiles for the distribution path.

Use matching certificate/profile types:

| Workflow export method | Certificate | Provisioning profiles |
| --- | --- | --- |
| `debugging` | Apple Development | Development profiles for both targets |
| `release-testing` | Apple Distribution | Ad Hoc profiles for both targets |
| `app-store-connect` | Apple Distribution | App Store profiles for both targets |

Each provisioning profile must include the App Group capability. Regenerate the
profiles after changing capabilities or App Groups.

## GitHub Actions secrets

Add these repository secrets in GitHub under `Settings > Secrets and variables
> Actions`:

| Secret | Value |
| --- | --- |
| `IOS_TEAM_ID` | Apple Developer Team ID |
| `IOS_APP_BUNDLE_ID` | App bundle ID |
| `IOS_KEYBOARD_BUNDLE_ID` | Keyboard extension bundle ID |
| `IOS_APP_GROUP` | Shared App Group identifier |
| `IOS_CERTIFICATE_P12_BASE64` | Base64-encoded `.p12` certificate export |
| `IOS_CERTIFICATE_PASSWORD` | Password used when exporting the `.p12` |
| `IOS_APP_PROVISIONING_PROFILE_BASE64` | Base64-encoded app `.mobileprovision` |
| `IOS_KEYBOARD_PROVISIONING_PROFILE_BASE64` | Base64-encoded keyboard `.mobileprovision` |

On Windows PowerShell, encode a local file and copy it to the clipboard:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\certificate.p12")) | Set-Clipboard
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\app.mobileprovision")) | Set-Clipboard
```

Repeat the second command for the keyboard extension profile.

## Run the signed build

1. Open the repository on GitHub.
2. Go to `Actions > iOS Signed Build`.
3. Choose `Run workflow`.
4. Select the export method matching your certificate and provisioning
   profiles.
5. Download the `QuickTask-iOS-signed-*` artifact after the workflow completes.

The workflow validates that each profile matches the expected bundle ID and
contains the configured App Group before running `xcodebuild archive`.

## Notes

- The workflow only exports a signed IPA artifact. Upload to TestFlight/App
  Store Connect is a separate step.
- `app-store-connect` builds require a matching App Store Connect app record
  before upload.
- A real-device validation pass is still required for the keyboard extension
  and target apps.
