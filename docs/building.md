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
# On Windows, package with --win --x64 --publish never -c.extraMetadata.yogurtPreview=true instead.
```

Installers land in `app/dist/`. The local Mac preview uses an ad-hoc signature. The local Windows preview is unsigned. Once a local Mac installer is verified, remove its generated `.app` under `app/dist/` and keep the `.dmg`. `app/scripts/release-mac.sh` removes its verified bundle automatically.

## CI and release

- **CI** runs type checking, unit tests and desktop smoke tests on pull requests and changes to `main`. Select **Run all macOS desktop specs** on a manual run for the full suite.
- **Preview builds** builds Apple Silicon macOS and Windows x64 installers on demand in GitHub Actions. Download the installers under **Artifacts** after the smoke checks pass.
- **Release** verifies that an annotated release tag matches `app/package.json` and points to a commit on `main`. A feature preview tag such as `v0.4.0-beta.1` publishes a GitHub prerelease with both installers and checksums after the package checks pass. A stable tag builds signed Windows packages and stages a draft with checksums. To also publish a signed, notarized Mac build on stable tags, set the repository variable `YOGURT_INCLUDE_MAC_STABLE=true` after configuring Apple credentials. Beta tags still build both platforms. Downloads use GitHub by default.

For each feature release, merge a version bump and run `sh app/scripts/release.sh X.Y.Z-beta.N` from an up-to-date `main`. For a stable release, use `sh app/scripts/release.sh X.Y.Z`, then review and publish the draft. If a package check fails, fix the setup and rerun before publishing.

Configure signing credentials before distributing notarized Mac packages and signed Windows packages:

| Platform | GitHub configuration |
| --- | --- |
| Apple Silicon macOS | Secrets `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID` |
| Windows x64 | Variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `WINDOWS_PUBLISHER_NAME`, `WINDOWS_CERT_PROFILE`, `WINDOWS_SIGNING_ACCOUNT`, and `WINDOWS_SIGNING_ENDPOINT` |

Put signing configuration in the `release-signing` environment when the repository plan supports it. The Apple credentials can also be set as repository Actions secrets. Use a **Developer ID Application** certificate and export it with its private key as a password-protected `.p12`.

Set the repository Actions variable `YOGURT_NOTARIZE_MAC_PRERELEASES` to `true` once the Apple credentials are in place. Beta tags will produce a signed and notarized Mac installer without requiring Windows signing. The build validates the notarization tickets and Gatekeeper status for the app and disk image before publishing the installer. Without Apple credentials, beta tags use ad-hoc Mac signing and macOS can require a first-launch exception.

For a signed stable Windows release, configure Azure Artifact Signing with a federated identity for this repository and environment. For a Windows-only release without publisher signing, set the Actions variable `YOGURT_UNSIGNED_WINDOWS_TAG` to the exact tag, such as `v0.4.0`, before pushing it. Keep `YOGURT_INCLUDE_MAC_STABLE` off. The workflow still signs the update manifest, stages a draft and leaves publication to the maintainer. Verify the installer and remove the variable after the release. A signing failure never selects this path automatically.

The Windows CI installer check on this repository upgrades a checksum-pinned beta.15 installation in a disposable runner profile. It checks a synthetic meeting with manual corrections and a custom model folder after restart. The script resets the profile and should only run on a disposable machine.

Private installers are downloaded by signed-in repository members. The builds keep the in-app updater disabled because GitHub requires credentials to read private release assets.
