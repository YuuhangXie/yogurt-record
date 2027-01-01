# Yogurt Record

**Record meetings on your computer, correct who said what, and trace decisions back to the conversation.**

[简体中文](README.md) · English　|　[User guide](docs/guide.en.md) · [Releases](https://github.com/YuuhangXie/yogurt-record/releases) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/YuuhangXie/yogurt-record/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/YuuhangXie/yogurt-record/actions/workflows/ci.yml) [![Release](https://github.com/YuuhangXie/yogurt-record/actions/workflows/release.yml/badge.svg)](https://github.com/YuuhangXie/yogurt-record/actions/workflows/release.yml)

Yogurt Record captures the sound playing on your computer and, if you choose, your microphone. You can also import a recording. No account is required and no bot joins the call. **Transcription, summaries and Ask run locally by default.** Each can use a separate external API.

[Download for Windows](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-windows-x64.exe) · [Download for macOS](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-mac-arm64.dmg) · [Download for Linux](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-linux-x86_64.AppImage)

![A sample cycling map review in Yogurt Record. A folder groups meetings, the summary lists decisions and actions, and Ask identifies an unassigned task.](docs/assets/summary-en-US.png)

*The screenshot uses a fictional meeting and sample answers.*

## Download

| Platform | Stable installer | First run |
| --- | --- | --- |
| Windows 10 version 2004 or newer, x64 | [EXE](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-windows-x64.exe) | Choose the app and model folders. Current Windows installers have no publisher signature. |
| macOS 14.4 or newer, Apple silicon | [DMG](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-mac-arm64.dmg) | Drag Yogurt Record to Applications. Open it there and review audio permissions. |
| Linux x86_64, Ubuntu 22.04 or compatible | [AppImage](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-linux-x86_64.AppImage) | Make the file executable and run it from a writable folder. Requires PulseAudio or compatible PipeWire. |

Allow at least 8 GB of RAM and disk space for local models and recordings. Setup downloads models chosen for your computer. See the [latest stable release](https://github.com/YuuhangXie/yogurt-record/releases/latest) for checksums and package details. [All releases](https://github.com/YuuhangXie/yogurt-record/releases) includes betas.

## Try one meeting

1. **Check the inputs.** Get consent before you record. To listen only, turn off **Record microphone** in Yogurt Record. Muting your call app leaves this input unchanged.
2. **Record or import.** Choose **Record**. On Windows and macOS, the adjacent menu also records a display or window. **Upload a file** accepts MP3, M4A, WAV and [supported MP4 files](docs/guide.en.md#import-and-playback).
3. **Check the transcript.** Enable local voice grouping under **Settings → Beta → Tell speakers apart**. Open **Edit transcript** and play a timestamp. Click a speaker to move one segment, rename a group or merge all its lines.
4. **Follow up.** Read the summary, then ask “Who will confirm the riders by Thursday?” Check names, dates and decisions against the recording before sharing Word, Markdown, plain text or SRT files.

## Find your next step

| Task | Guide |
| --- | --- |
| Set up audio, permissions and updates | [Desktop setup](docs/guide.en.md#install-and-update) |
| Handle long recordings, speaker groups and subtitles | [Meeting workflow](docs/guide.en.md#transcripts-and-speakers) |
| Choose local models, Qwen speech or a compatible chat endpoint | [Model settings](docs/guide.en.md#choose-models) |
| Understand data sharing, backups and migration | [Privacy and backup](docs/guide.en.md#privacy-and-backup) |
| Search meetings from another AI app | [MCP setup and access](integrations/mcp/README.md) |
| Find a fix or report a bug | [Troubleshooting](docs/guide.en.md#troubleshooting) · [Issues](https://github.com/YuuhangXie/yogurt-record/issues/new/choose) · [Security](SECURITY.md) |

[Build from source](docs/building.md) · [Architecture](docs/architecture.md) · [Release process](docs/releases.md) · [中文文档](docs/README.md)

## License and credits

Yogurt Record builds on Yogurt by Frigade and is distributed under the [MIT license](LICENSE). Models and dependencies retain their own terms, including Parakeet TDT 0.6B v3 (NVIDIA, CC BY 4.0), Nemotron 3 Diarization and TitaNet Large (NVIDIA, CC BY 4.0). See [third-party notices](THIRD_PARTY_NOTICES.md).
