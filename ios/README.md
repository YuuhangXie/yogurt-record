# iPhone and Apple Watch development targets

[Desktop project](../README.en.md) · [中文文档](../docs/README.md) · [Test fixtures](Fixtures/README.md)

This directory retains the Swift targets from Yogurt. The current Yogurt Record desktop releases have **no phone pairing control**. The mobile sources, simulator previews and interoperability tests are separate from desktop distribution. Do not expect pairing or desktop sync from a released installer.

## What is here

| Target | Source and purpose |
| --- | --- |
| Yogurt | [iPhone UI](Yogurt/) for recording, transcripts, notes, search and Ask. On-device text features depend on Apple Intelligence availability. |
| YogurtWatch | [watchOS app](YogurtWatch/) embedded by the phone target |
| YogurtKit | [Swift package](YogurtKit/Package.swift) for meeting storage, search, notes and related tests |
| WatchTransfer | [Swift package](WatchTransfer/Package.swift) for transfer between the watch and phone |

The [XcodeGen project definition](project.yml) targets iOS 26 and watchOS 26. Use a Mac with Xcode 26, the relevant platform SDKs and Swift 6.2. The packages declare macOS 15 for host tests.

## Run checks on a Mac

From the repository root, use temporary build directories to keep test outputs separate.

```sh
work="$(mktemp -d)"
swift test --package-path ios/YogurtKit --scratch-path "$work/kit"
swift test --package-path ios/WatchTransfer --scratch-path "$work/watch"
python3 ios/Tests/check-lock.py
```

The last command checks launch assets, lock behavior and reveal transitions. The Swift tests exercise [shared reference fixtures](Fixtures/README.md). A passing test against a simulator or test server does not mean the current desktop app exposes mobile pairing.

## Build for development

Open [Yogurt.xcodeproj](Yogurt.xcodeproj/) in Xcode. Choose the `Yogurt` scheme and an iOS 26 simulator. To perform a compile check without signing, run from the repository root.

```sh
build_dir="$(mktemp -d)"
xcodebuild -project ios/Yogurt.xcodeproj -scheme Yogurt \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$build_dir" CODE_SIGNING_ALLOWED=NO build
```

For a device build, choose your own development team for both targets and matching, unique bundle identifiers. Keep the watch companion identifier aligned with the phone bundle. Do not commit personal signing changes. To regenerate the Xcode project after intentional source or target changes, run `xcodegen --spec ios/project.yml` and review the generated diff.

## Inspect a screen with sample data

Use a dedicated simulator. Under **Run → Arguments** in the Debug scheme, start with `-onboarded YES -sample YES`. Add one destination at a time.

| Launch arguments | View |
| --- | --- |
| `-openSearch map` or `-openAsk "Who owns the next step?"` | Search or Ask |
| `-openMeeting <id> -openTab transcript` | A known sample meeting. Other tabs include `summary` and `mine`. |
| `-openMeeting <id> -openAtMs 5000` | The transcript at a particular point |
| `-openSettings YES` | Settings |
| `-openRecord YES -previewRecording YES` | Recording preview |
| `-previewNoAppleIntelligence YES` | Model unavailable state |
| `-previewComputer YES -previewStatus offline` | Simulated connection state only |

For onboarding, use `-onboarded NO` with `-onboardingStep welcome` instead. Remove preview arguments before checking actual device behavior. Clear only disposable simulator data and temporary builds after testing.
