# Build and run Yogurt Record locally

## You need

- Node.js 24 and pnpm 10.7.0
- CMake
- **Mac:** Xcode Command Line Tools
- **Windows:** Rust, the Vulkan SDK, Visual Studio C++ Build Tools
- **Linux:** Rust, the Vulkan SDK, `libpulse-dev`, `pkg-config`. On Ubuntu 24.04 or newer, these packages can stand in for the Vulkan SDK:

  ```sh
  sudo apt install libpulse-dev pkg-config libvulkan-dev glslc spirv-headers
  ```

On Linux, clone into a folder whose path has no spaces: Electron's sandbox can't start from one.

## Run it

```sh
git clone https://github.com/YuuhangXie/yogurt-record.git
cd yogurt-record
pnpm install --frozen-lockfile
pnpm -C app native   # builds the audio, system and transcription helpers (first time, and after they change)
pnpm dev             # opens Yogurt from source
```

The first run downloads the AI models, like the installed app.

- **Separate profile:** `YOGURT_USER_DATA=/tmp/yogurt-dev pnpm dev` keeps your real meetings out of it.
- **Without models:** `YOGURT_FAKE=1 pnpm dev` swaps in a fake transcriber, notes model and call audio, so the whole app runs in seconds.
- **Linux sandbox:** on Ubuntu 24.04 and other systems that turn off unprivileged user namespaces, Electron's sandbox helper must be owned by root. `pnpm dev` prints the two `sudo` commands when it isn't, and they're needed again after `node_modules` is reinstalled.

## Test

```sh
pnpm -C app typecheck
pnpm -C app test   # unit tests
pnpm -C app e2e    # builds, then drives the app with Playwright in fake mode
```

## Build an installer

```sh
pnpm -C app build
pnpm -C app exec electron-builder --mac dmg --arm64 --publish never -c.mac.identity=- -c.mac.hardenedRuntime=false -c.mac.notarize=false -c.extraMetadata.yogurtPreview=true
# Windows
pnpm -C app exec electron-builder --win --x64 --publish never -c.extraMetadata.yogurtPreview=true
# Linux
pnpm -C app exec electron-builder --linux AppImage --x64 --publish never -c.extraMetadata.yogurtPreview=true
```

Installers land in `app/dist/`. The local Mac preview uses an ad-hoc signature. The local Windows preview is unsigned. Once a local Mac installer is verified, remove its generated `.app` under `app/dist/` and keep the `.dmg`. `app/scripts/release-mac.sh` removes its verified bundle automatically.

## CI and release

- **CI** runs type checking, unit tests and desktop smoke tests on pull requests and changes to `main`. Select **Run all macOS desktop specs** on a manual run for the full suite.
- **Preview builds** packages Windows x64, macOS Apple Silicon and Linux x86_64 on their own runners. Run this workflow manually to download temporary installers from **Artifacts**. Preview builds have in-app updates disabled.
- **Release** verifies that the annotated tag matches `app/package.json` and points to a commit on `main`. Every beta and stable tag builds all three desktop packages and runs the packaged helper checks. Beta tags publish a prerelease. Stable tags stage a draft for review.
- The release job uses the Actions secret `YOGURT_RELEASE_MANIFEST_KEY` for Sparkle and the release manifest. Its public key must match the one bundled with the app. One list drives the SHA-256 sums, signed manifest and uploads. A missing package or an AppImage feed with a different version, path or SHA-512 prevents publication.

| Platform | Required downloads and updates |
| --- | --- |
| Windows x64 | `Yogurt-windows-x64.exe`. Signed Windows releases also include a setup alias and `latest.yml`. |
| macOS ARM64 | `Yogurt-mac-arm64.dmg`, `Yogurt-mac-arm64.zip`, `sparkle.xml` and `sparkle-github.xml`. A notarized stable release also includes `latest-mac.yml`. |
| Linux x86_64 | `Yogurt-linux-x86_64.AppImage` and `latest-linux.yml`. Launch the AppImage directly to use its update feed. |

For each feature release, merge a version bump and run `sh app/scripts/release.sh X.Y.Z-beta.N` from an up-to-date `main`. For a stable release, use `sh app/scripts/release.sh X.Y.Z`, then review and publish the draft. If a package check fails, fix the setup and rerun before publishing.

Configure signing credentials before distributing notarized Mac packages and signed Windows packages:

| Platform | GitHub configuration |
| --- | --- |
| Apple Silicon macOS | Secrets `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID` |
| Windows x64 | Variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `WINDOWS_PUBLISHER_NAME`, `WINDOWS_CERT_PROFILE`, `WINDOWS_SIGNING_ACCOUNT`, and `WINDOWS_SIGNING_ENDPOINT` |

Restrict the `release-signing` environment to release tags (`v*`). Store all five Apple secrets in that environment. Export a **Developer ID Application** certificate with its private key as a password-protected `.p12` and store its Base64 encoding and password separately. Use an Apple Account app-specific password for notarization. Keep the Apple Account login password out of Actions.

CI checks the app and DMG against the configured Apple team and requires the hardened runtime on the app. It verifies the stapled tickets and Gatekeeper assessments for both packages. Signing credentials are scoped to the packaging step. The installed app, engine smoke tests and update feed signing use no Apple credentials.

Set `YOGURT_NOTARIZE_MAC_STABLE=true` for Apple signing and notarization of stable packages. The older `YOGURT_INCLUDE_MAC_STABLE=true` also requests notarization if the new setting is absent. Use `YOGURT_NOTARIZE_MAC_PRERELEASES=true` for beta tags. Without notarization, macOS builds use an ad-hoc signature and may require first-launch approval. Both modes verify the app and disk image and sign Sparkle updates.

Set `YOGURT_WINDOWS_SIGNING=azure` for publisher signing of stable Windows builds. Set it to `unsigned` to build without a Windows publisher certificate. If unset, Azure signing is required unless `YOGURT_UNSIGNED_WINDOWS_TAG` matches this exact tag. Windows betas omit publisher signing. A requested signing or notarization failure stops the release. These settings have no effect on the set of platforms built.

The Windows CI installer check on this repository upgrades a checksum-pinned beta.15 installation in a disposable runner profile. It checks a synthetic meeting with manual corrections and a custom model folder after restart. The script resets the profile and should only run on a disposable machine.

Private installers are downloaded by signed-in repository members. The builds keep the in-app updater disabled because GitHub requires credentials to read private release assets.
