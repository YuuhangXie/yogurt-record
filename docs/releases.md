# Desktop release guide

[Documentation](README.md) · [Local builds](building.md) · [Release history](../CHANGELOG.md) · [GitHub Releases](https://github.com/YuuhangXie/yogurt-record/releases)

The [tag workflow](../.github/workflows/release.yml) calls [the shared packaging workflow](../.github/workflows/preview.yml). It builds Windows x64, macOS arm64 and Linux x86_64 for both stable and beta releases. A signing choice changes the checks and metadata. All three platforms remain required.

## Choose the right build

| Goal | Trigger | Result |
| --- | --- | --- |
| Verify a change | [CI](https://github.com/YuuhangXie/yogurt-record/actions/workflows/ci.yml) on applicable pull requests and main pushes | Type checks, unit tests and desktop smoke tests. Manual dispatch can run the full macOS suite. |
| Try an installer | [Preview builds](https://github.com/YuuhangXie/yogurt-record/actions/workflows/preview.yml) manual dispatch | Temporary Actions artifacts, with in-app updates disabled. |
| Publish a beta | Annotated `vX.Y.Z-beta.N` tag, N starts at 1 | After checks, the draft becomes a prerelease and is excluded from Latest. |
| Prepare a stable version | Annotated `vX.Y.Z` tag | The workflow leaves a draft for review and manual publication. |

Documentation-only changes generally need no app version or release tag. Changes to files bundled in installers take effect in the next build.

## Before tagging

1. Review the changes on `main`, the [changelog](../CHANGELOG.md), platform support and any changes to permissions, storage or model traffic. Record manual verification with synthetic data. Distinguish app-level checks from actual operating-system recording tests.
2. Merge the intended version in [app/package.json](../app/package.json). Verify CI, especially install and upgrade checks on Windows. The current CI upgrade test resets a disposable profile. Never run its reset steps against a personal profile.
3. Confirm signing configuration below. Use a clean checkout of the publishing repository. Review the exact commit and version with these read-only checks.

```sh
git branch --show-current
git status --short
git log -1 --oneline
node -p "require('./app/package.json').version"
```

4. When ready to publish the tag, run the following **once** from the repository root. This command creates and pushes a tag. A beta will become public automatically after successful checks.

```sh
version="$(node -p "require('./app/package.json').version")"
sh app/scripts/release.sh "$version"
```

[release.sh](../app/scripts/release.sh) checks the version, clean working tree, `main` and equality with `origin/main`. Actions checks tag syntax, annotated tag type, ancestry on main and the package version. Track the [release run](https://github.com/YuuhangXie/yogurt-record/actions/workflows/release.yml) for that tag.

## Signing configuration

Keep secret values out of commits, artifacts, screenshots and logs. Scope the `release-signing` environment to intended release tags. A preview does not need release credentials.

| Purpose | Configuration |
| --- | --- |
| Update trust | The Actions secret `YOGURT_RELEASE_MANIFEST_KEY` is used for update signing. Its public key must match the [key bundled in the app](../app/src/main/release-public-key.json). Preserve compatibility with installed clients. |
| Apple signing and notarization | In `release-signing` use `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. The password-protected P12 needs a Developer ID Application certificate and its private key. Use an app-specific password for notarization. |
| Apple build selection | Set `YOGURT_NOTARIZE_MAC_STABLE=true` for stable. If absent, the workflow checks the older `YOGURT_INCLUDE_MAC_STABLE` variable. `YOGURT_NOTARIZE_MAC_PRERELEASES=true` enables notarization for beta. Other builds use ad hoc signing. |
| Windows publisher signature | Stable uses `YOGURT_WINDOWS_SIGNING=unsigned` or `azure`. When unset, Azure is required unless `YOGURT_UNSIGNED_WINDOWS_TAG` matches the exact tag. Betas omit publisher signing. The update manifest is signed in both cases. |
| Optional Windows Azure configuration | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `WINDOWS_PUBLISHER_NAME`, `WINDOWS_CERT_PROFILE`, `WINDOWS_SIGNING_ACCOUNT` and `WINDOWS_SIGNING_ENDPOINT` are variables used by the signed path. |

For notarized builds the Mac job checks the signing team, hardened runtime, stapled tickets and Gatekeeper assessments. Both the application and DMG must pass the relevant checks. Review failures before retrying. Do not weaken the requested signing mode to turn a failed job green.

## Review and publish

The [manifest script](../app/scripts/sign-update-manifest.mjs) defines the asset set, verifies feed consistency and produces `SHA256SUMS.txt` and `update-manifest.json`. It checks the Linux feed's version, path and SHA-512. Missing or empty required assets block publication.

| Platform | Always required | Conditional |
| --- | --- | --- |
| Windows | `Yogurt-windows-x64.exe` | Publisher-signed builds also require `Yogurt-windows-x64-setup.exe` and `latest.yml`. |
| macOS | `Yogurt-mac-arm64.dmg`, `Yogurt-mac-arm64.zip`, `sparkle.xml`, `sparkle-github.xml` | Notarized stable builds add `latest-mac.yml`. |
| Linux | `Yogurt-linux-x86_64.AppImage`, `latest-linux.yml` | Run the actual AppImage for update testing. |

- Review the draft title, channel, version and notes. Describe user-visible changes, platform exceptions, signing status and migration steps. Check the asset list against the table.
- Test the downloaded packages in isolated profiles. Check the launcher, a short meeting, playback, retained edits, a backup import and an upgrade from the preceding version. Keep the previous test installer available until verification ends.
- Publish a stable draft only after review. Check the [Latest link](https://github.com/YuuhangXie/yogurt-record/releases/latest), all three download buttons and the update channel from an older installation. A beta should be visible in prereleases without replacing Latest.
- Eject test images and clean generated app copies. Never remove an installed copy, user profile or source recording as part of build cleanup.

## Recovery

- **No tag was pushed.** Resolve branch, version or working-tree errors before trying again. Check whether a local tag was created if the push failed.
- **A job failed.** Inspect the first failing platform or manifest step. Retry a transient failure on the same commit. If code must change, merge the fix and issue a new version.
- **Partial draft.** The workflow can add missing files to a draft, compares existing files byte for byte and stops on conflicting bytes. Review mismatches before changing the draft. It skips already published releases.
- **Published regression.** Document the affected version and publish a corrected higher version. Keep published tags and checksums stable. A channel change will not automatically downgrade users.

## Optional update mirror

The default public distribution uses GitHub Releases directly. A compatible HTTPS mirror is optional on Windows and macOS. It needs no provider-specific storage integration in the app.

1. Copy the versioned assets, including the EXE, DMG, Mac ZIP and `sparkle.xml`, under the exact tag, for example `v0.4.4/`. Check their availability and hashes first.
2. Publish the unchanged signed `update-manifest.json` at the mirror root as `stable.json` for stable or `beta.json` for beta. Publish this pointer last. Cache versioned assets longer than the channel pointers.
3. Set **Settings → General → Updates → App update mirror** to the HTTPS base URL. Test from the previous release and with each channel. Clear the setting to return to GitHub.
4. Optional GitHub-hosted model dependencies can use `models/github.com/<original-path>`. A Hugging Face-compatible mirror uses the separate model download setting. Inference endpoints are configured separately.

See [release discovery](../app/src/main/updateReleases.ts), [manifest validation](../app/src/main/releaseManifest.ts) and [model download source selection](../app/src/main/modelDownloadSources.ts).
