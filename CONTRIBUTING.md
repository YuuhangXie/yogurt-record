# Contributing to Yogurt Record

[首页](README.md) · [English home](README.en.md) · [Build and test](docs/building.md) · [Architecture](docs/architecture.md)

欢迎用中文或英文提交问题和贡献。请用可公开的虚构示例，避免上传会议原件、真实逐字稿、密钥或完整日志。文档修订可以直接提交，涉及新功能或新会议客户端时，建议先讨论目标和平台范围。

We welcome fixes, accessibility improvements, translations and clearer instructions. Use Chinese or English. For a new feature or meeting client, start with the use case and target platforms in an issue so others can help choose the right scope.

## Report a problem

1. Search [existing issues](https://github.com/YuuhangXie/yogurt-record/issues) for the symptom and your platform. For suspected vulnerabilities, use [the security policy](SECURITY.md).
2. Check [troubleshooting in Chinese](docs/troubleshooting.md) or [English](docs/guide.en.md#troubleshooting). If you can reproduce it, [open an issue](https://github.com/YuuhangXie/yogurt-record/issues/new/choose).
3. Include app version, OS and architecture, install source, steps, expected behavior and actual result. For audio, mention mic state, system sound scope, approximate duration, container, language and whether you used local or external processing.
4. Use fictional meeting text. For a diagnostic excerpt, redact personal paths, meeting links, device names, account identifiers, keys and tokens. Avoid public uploads of a real session, backup or full log.

Preview the [bug report](.github/ISSUE_TEMPLATE/bug_report.md) or [feature request](.github/ISSUE_TEMPLATE/feature_request.md) template before posting.

## Work on a change

- Create a branch from an up-to-date `main` in your fork. Keep the pull request focused on one behavior. Use [a disposable profile](docs/building.md#run-in-a-disposable-profile) for testing.
- Follow the existing patterns in the affected module. Route renderer actions through preload and validate main-process inputs. Gate platform differences explicitly. A missing audio source should be visible to the user.
- For transcript changes, check that an old meeting still opens and that manual edits, timing and speaker assignments survive. For networking changes, explain exactly when requests happen and what they send.
- Put interface strings through the existing [localization system](app/src/shared/locales/). Verify long labels and a Chinese example. Include keyboard and focus behavior in UI tests where relevant.
- Keep generated installers, personal configuration, local planning files and test profiles out of Git. This repository disables FFSPEC and its hooks.
- Read and verify every change you submit. Describe only tests you actually ran, including any limitations.

## Choose verification that fits

| Change | Useful evidence |
| --- | --- |
| Documentation | Run `node docs/check-links.mjs` with new files staged, render changed Markdown and follow the affected instructions. No app screenshot is necessary for a text-only fix. |
| TypeScript logic | Run `pnpm -r typecheck` and `pnpm -r test`. Add a regression case when fixing a bug. |
| Desktop UI | Run the affected [Playwright specs](app/e2e/), exercise the flow in a running app and include before/after images or a short clip with synthetic content. |
| Capture, playback or timing | Explain the device, source and track configuration. Verify a real capture where possible. Label simulated audio or provider services clearly. |
| Schema, backup or updates | Exercise a previous version's data in an isolated profile. Record what was restored or preserved. Use [preview builds](docs/releases.md#choose-the-right-build) for installer testing. |
| Integrations or Swift | Run the checks in the relevant [MCP](integrations/mcp/README.md), [Raycast](integrations/raycast/README.md) or [iOS](ios/README.md) guide. |

## Submit the pull request

Use the [pull request template](.github/PULL_REQUEST_TEMPLATE.md). Explain the problem, visible effect and manual checks, including the OS and result. Mention untested platforms and remaining risks. Update the relevant guide and both READMEs if the public workflow changes. Leave version bumps and release tags to the [release process](docs/releases.md).

Preserve existing attribution. Before adding a binary, font, model or fixture, document its origin, terms, version and any conversion in [third-party notices](THIRD_PARTY_NOTICES.md) or the relevant fixture guide.
