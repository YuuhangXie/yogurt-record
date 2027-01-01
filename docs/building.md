# Build and run Yogurt Record

[Documentation](README.md) · [Contributing](../CONTRIBUTING.md) · [Architecture](architecture.md) · [Release process](releases.md)

Run commands from the repository root unless a section says otherwise. To use the app without building it, [download an installer](https://github.com/YuuhangXie/yogurt-record/releases/latest).

## Prepare the toolchain

Use Git, Node.js **24** ([.nvmrc](../.nvmrc)), pnpm **10.7.0** ([package.json](../package.json)) and CMake. Run `node --version` and `pnpm --version` first. If Corepack is available, `corepack pnpm` selects the pinned package manager for commands run in this checkout.

| Build host | Additional requirements |
| --- | --- |
| Windows x64 | Visual Studio C++ Build Tools, Rust with rustup, Vulkan SDK and PowerShell. Use a shell with the C++ toolchain available. |
| Apple silicon Mac | Xcode with Swift, command line tools and the macOS 26 SDK used by CI. Run `xcodebuild -version` and `xcrun --sdk macosx --show-sdk-version`. |
| Linux x86_64 | Rust with rustup, Vulkan SDK, `libpulse-dev`, `pkg-config`, PulseAudio or a compatible PipeWire session. Use a checkout path without spaces for the Electron sandbox helper. |

On Ubuntu 24.04 the distribution's Vulkan tools can substitute for the SDK.

```sh
sudo apt install build-essential cmake libpulse-dev pkg-config libvulkan-dev glslc spirv-headers
```

## Install and build native helpers

```sh
git clone https://github.com/YuuhangXie/yogurt-record.git
cd yogurt-record
pnpm install --frozen-lockfile
pnpm -C app native
```

The [native build](../app/scripts/native.mjs) stages Nemotron and builds audio, system, MCP and speech helpers for the host. It may download source archives, pinned toolchains and runtime assets. Rerun it after changing a helper. Fake mode avoids live model inference in the app. It does not make dependency installation network-free.

## Run in a disposable profile

The development app normally shares the installed app's profile. Use a fresh directory for tests, especially when working on storage, updates, provider settings or microphone capture. Keep the app's key files and real meeting database out of the checkout.

**Windows PowerShell** in a fresh terminal

```powershell
$env:YOGURT_USER_DATA = Join-Path $env:TEMP ("yogurt-dev-" + [guid]::NewGuid())
$env:YOGURT_FAKE = '1'
pnpm dev
```

**macOS or Linux**

```sh
profile="$(mktemp -d)"
YOGURT_USER_DATA="$profile" YOGURT_FAKE=1 pnpm dev
```

The window should open with test substitutes for capture, speech and notes. For real-device testing, keep a separate profile and omit `YOGURT_FAKE`. In the PowerShell session above, run `Remove-Item Env:YOGURT_FAKE` first. Review recording permissions before capturing anyone. Use an absolute `YOGURT_MODELS_DIR` to choose a separate model cache.

If startup fails on Linux, read the [development launcher](../app/scripts/dev.mjs) diagnostics. On hosts that restrict user namespaces, verify the Electron sandbox helper path and permissions after reinstalling dependencies. Keep the sandbox enabled.

## Test the change

| Scope | Command |
| --- | --- |
| Workspace TypeScript | `pnpm -r typecheck` |
| Workspace unit tests | `pnpm -r test` |
| Targeted tests | `pnpm -C app exec vitest run test/transcriptEdits.test.ts test/backup.test.ts` |
| Build and run one desktop spec | `pnpm -C app e2e modelProviders.spec.ts` |
| Reuse a current build in `app/out` | `pnpm -C app exec playwright test settingsSections.spec.ts` |
| Full desktop suite on macOS | `pnpm -C app e2e` |
| Documentation links and images | `node docs/check-links.mjs` |

The [documentation workflow](../.github/workflows/docs.yml) checks tracked Markdown links, images and heading fragments without contacting external sites. Stage new files before running the checker locally. Verify release assets and external attribution links separately.

The [desktop tests](../app/e2e/) launch Electron with temporary profiles. Install the Playwright video helper with `pnpm -C app exec playwright install ffmpeg` if required. For Linux CI, use a graphical session or Xvfb. See [CI](../.github/workflows/ci.yml) for the platform filters, smoke tests and optional full macOS shards. Neither a mocked provider nor fake audio demonstrates real transcription quality.

The [MCP launcher](../integrations/mcp/README.md), [Raycast extension](../integrations/raycast/README.md) and [Swift targets](../ios/README.md) have separate test instructions. The root pnpm workspace includes `app` and `packages/*`.

## Make a local preview

Use the target operating system. Start with `pnpm -C app build`, then choose one command. Preview packages disable the in-app updater.

**Windows x64**

```powershell
pnpm -C app exec electron-builder --win --x64 --publish never -c.extraMetadata.yogurtPreview=true
```

**macOS Apple silicon**

```sh
pnpm -C app exec electron-builder --mac dmg --arm64 --publish never -c.mac.identity=- -c.mac.hardenedRuntime=false -c.mac.notarize=false -c.extraMetadata.yogurtPreview=true
```

**Linux x86_64**

```sh
pnpm -C app exec electron-builder --linux AppImage --x64 --publish never -c.extraMetadata.yogurtPreview=true
```

Look in `app/dist/`. The local Windows command produces an unsigned installer. The Mac command uses an ad hoc signature. After testing, eject mounted images and remove only the generated test bundle under `app/dist/` so application search shows the installed copy. Keep the installer if needed. Do not publish these previews as releases.

For a one-off cross-platform build, use [Preview builds](https://github.com/YuuhangXie/yogurt-record/actions/workflows/preview.yml). The [release guide](releases.md) covers tagged builds, platform signing and the updater.
