<p align="center"><a href="https://github.com/YuuhangXie/yogurt-record"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme-banner-app-dark.webp"><img src="docs/assets/readme-banner-app-light.webp" width="880" alt="Yogurt Record. AI meeting notes without a bot. The app showing a launch planning meeting with Ask open."></picture></a></p>

<div align="center"><strong>Yogurt Record</strong></div>
<div align="center">Private AI meeting notes, with no bot in your call.<br />A free, open-source alternative to Granola, Otter and Fireflies.</div>
<br />
<div align="center">
<a href="https://github.com/YuuhangXie/yogurt-record/releases">Downloads</a>
<span> · </span>
<a href="https://github.com/YuuhangXie/yogurt-record">GitHub</a>
</div>

## Introduction

Yogurt Record records your microphone and call audio, with optional screen or window video, then transcribes and summarizes on your Mac, Windows or Linux computer. It names speakers from Zoom, Teams and Meet and answers questions across meetings with sources.

## Why

Our conversations should be our own business. Good notes shouldn't need third-party servers or an account. Yogurt Record records, transcribes and summarizes on your computer by default.

## Download

[Latest stable release](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [Windows 中文使用指南](docs/windows-zh-CN.md)

| Desktop | Installer | First run |
| --- | --- | --- |
| Windows x64 | [Download the EXE](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-windows-x64.exe) | Choose the app and model folders. Windows may show an unknown publisher warning. |
| macOS Apple Silicon | [Download the DMG](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-mac-arm64.dmg) | Drag Yogurt Record to Applications and open it from there. Check the release notes for Apple notarization status. |
| Linux x86_64 | [Download the AppImage](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/Yogurt-linux-x86_64.AppImage) | Run `chmod +x Yogurt-linux-x86_64.AppImage` and start the file from a writable folder. |

Check the installer against [SHA256SUMS.txt](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/SHA256SUMS.txt). The [signed manifest](https://github.com/YuuhangXie/yogurt-record/releases/latest/download/update-manifest.json) covers the same files. [GitHub Releases](https://github.com/YuuhangXie/yogurt-record/releases) lists beta versions as **Pre-release**. [On-demand builds](https://github.com/YuuhangXie/yogurt-record/actions/workflows/preview.yml) produce all three installers with update checks disabled.

Choose **Stable releases** or **Beta releases** under **Settings → Updates**. Beta includes both channels. An installed beta starts on the beta channel, and an installed stable release starts on the stable channel. Switching channels keeps the installed version until a newer release is available.

After an in-app download, choose **Restart to update**. Windows verifies the signed release manifest, macOS uses signed Sparkle updates and the Linux AppImage uses the GitHub update feed. Keep the AppImage in a writable folder for updates. If you installed macOS beta.10 or earlier, install beta.11 once from its disk image to enable Sparkle updates. Ad-hoc signed Mac builds may ask for recording permissions again after an update.

Published builds check GitHub Releases directly. On Windows and macOS, in **Settings → Updates → App update mirror**, enter a compatible HTTPS mirror or leave it blank for GitHub.

If Hugging Face is unreachable, model downloads automatically try [HF-Mirror](https://hf-mirror.com/) with the same model revision and SHA-256 check. **Settings → General → Model download source** can prefer the mirror or use Hugging Face only. An HTTPS `HF_ENDPOINT` can select another compatible model mirror.

### Hosting an update mirror


An HTTPS mirror can serve release discovery and installer files independently of GitHub. Copy `Yogurt-mac-arm64.dmg`, `Yogurt-windows-x64.exe`, `Yogurt-mac-arm64.zip` and `sparkle.xml` into a folder named for the release tag, such as `v0.4.0-beta.11/`. Then publish the release's `update-manifest.json` unchanged at the root as `beta.json` for a beta or `stable.json` for a stable release. Update the root manifest after the versioned files are reachable, and set the mirror's base URL in **Settings → Updates → App update mirror**.

Yogurt verifies the manifest against its bundled release public key and validates installers before running them. On macOS, Sparkle verifies both its XML feed and the update archive. CI signs these files with the release key in GitHub Actions. Give versioned update files a long cache lifetime and channel manifests a short one. The mirror may also serve public model dependencies hosted on GitHub under `models/github.com/<original-path>`. The app verifies them against the model catalog's checksums.

## What it does

- **Live transcripts.** The default local model turns speech into text as you talk. With a configured Qwen streaming model, the app can show a cloud preview and finalize the transcript and speaker groups after recording.
- **Microphone control.** In **Settings → Recording → Record microphone**, choose whether new recordings include your microphone. The in-call microphone control also lets you change it during a recording.
- **Screen and window recording.** On Mac and Windows, use the menu beside **Record** to choose a display or app window. Enter a speaker count in the picker or adjust it under Speaker groups during a recording. The live transcript shows connection and configuration issues when an external streaming model is selected. Play the saved video with subtitles from the transcript. Choose **Export MP4** to share a local H.264 video with meeting audio, microphone audio, both, or neither. Audio export requires AAC encoding support. Subtitles can be exported separately as SRT.
- **Check the audio first.** On Windows, choose a screen or window, then **Test audio for 5 seconds**. Watch the meters and listen to each enabled source. The test creates no meeting and sends nothing for transcription.
- **Windows audio scope.** In the screen picker choose all system sound, no system sound, or the selected window's app on Windows build 20348 or newer. The app option includes child processes, which can include multiple browser tabs. It never widens capture if the selected app is unavailable. Check the microphone separately. Separate audio processes outside the selected tree may be missed.
- **Record before setup finishes.** Enter the workspace while the local models download. A recording made before local speech recognition is ready waits for the model, unless transcription is set to manual. Chinese installations prioritize multilingual Whisper.
- **Long Qwen recordings.** Enter a total speaker count including yourself if you speak. A padded silent mic is skipped. An active mic reserves one speaker. The remote count is a hint. A rejected track can use the configured short model independently. Retrying an interrupted second track can reuse the remote result in the same app session.
- **Regroup speakers.** With saved audio and local speaker identification enabled, open **Speaker groups**, save the expected number, and select **Preview new groups**. Review and apply individual changes or undo them together. The original words, timestamps and manual assignments stay in place. Similar voices may be grouped together. The count limits new automatic groups. A manual preview also checks for short replies. Listen to an uncertain line and open it in the speaker editor to assign it yourself.
- **Transcript proofreading.** Open **Edit transcript** to correct text in place. Use a timestamp to audition one segment, or use its speaker name to reassign that segment, rename its group, or merge the entire group. Use **Undo** to reverse an edit during the current app session.
- **Meeting summaries.** Yogurt Record writes up the conversation and any notes you add.
- **Private by default.** Your audio, transcripts and AI processing stay on your computer.
- **Free and open source.** You can use Yogurt Record without an account.
- **Who said what.** Yogurt Record names speakers from Zoom, Teams and Meet on Mac, Windows and Linux.
- **Languages.** Pick any of 99 languages for meetings held in one, or Auto, which follows each side of the call in its own language and keeps up when someone switches languages mid-meeting.
- **Recording reminders.** Yogurt Record offers to record when a supported call starts. On macOS and Windows, the Tencent Meeting desktop app offers audio only or screen and audio when it shows its meeting controls. Feishu, Lark, DingTalk and WeCom can also prompt on a matching call title or invitation while the microphone is active. On Windows, detected in-call controls can trigger the prompt even when muted. Availability depends on what each client exposes. Enable **Settings → Notifications → Detect meetings automatically**, and on macOS grant Yogurt Accessibility access.
- **Answers with sources.** Yogurt Record answers questions across meetings and links to the source.
- **Folders and search.** You can find meetings by folder, title, notes or transcript.
- **Copy and export.** Save the displayed notes and corrected transcript as Word (.docx), UTF-8 text or Markdown. Export timed SRT subtitles separately. Hidden echoes are omitted.
- **Search Chinese meetings.** Ask about a known speaker and a local date range in Chinese, for example “上周张三提到的错误码是什么？”.
- **Local MCP server.** When you turn this on, apps on your computer can read your notes, transcripts, saved audio and each meeting's calendar details (attendees' names and emails).
- **Automatic stop.** By default, Yogurt Record stops recording when it detects that your call has ended. A recording you start yourself with New note asks first instead, since it may not be a call.

## Getting started

See the [user guide](docs/README.md) to set up recording, transcription and meeting notes.

## How it works

1. **Record.** Start with audio, or select a screen or app window to record video alongside the same meeting audio.
2. **Transcribe.** Yogurt Record uses whisper.cpp and, on supported Macs, Apple SpeechAnalyzer.
3. **Summarize and ask.** A local model runs through llama.cpp. For a screen recording, local summaries can also use text recognized from sampled video frames with built-in Chinese and English OCR data.

### Optional Qwen transcription

Set an external Qwen endpoint and API key in **Settings → Recording → Model providers**. The app uses three separately configurable models:

- **Real-time transcription**. Enter `qwen-audio-3.1-asr-flash-streaming` and select **During the call** to see a preview while recording. Final speaker groups are produced from the saved audio.
- **Short-file transcription**. `qwen-audio-3.1-asr-flash` processes saved audio in shorter overlapping requests and can show draft text as results arrive.
- **Long-file transcription**. When configured, `qwen-audio-3.1-asr-flash-filetrans` is preferred for recordings at least five minutes long or recordings with an expected speaker count. The count hint applies to the remote audio after reserving one person for an active microphone. For speaker separation, recordings over two hours use the short-file route. The asynchronous route uses Alibaba Cloud temporary storage in addition to the inference endpoint. The **Test connection** button uses a bundled public audio sample.

In **Settings → Recording & Notes → Model providers**, you can choose a local model or an external API separately for transcription, summaries and Ask. All three start locally. External transcription uses a Qwen speech endpoint and shows results as they arrive. External summaries send the transcript and notes to your OpenAI-compatible endpoint. External Ask sends the question, recent conversation and relevant meeting content to the selected endpoint when you ask. Search stays on your computer. Your selection is saved across restarts.

Yogurt Record keeps thinking enabled for DeepSeek V4 on the official API. Reasoning and the final answer share an output limit. If a reasoning request reaches that limit, the app can retry that step once with more room, using the same model and endpoint. The provider may bill both requests. Only the final answer is shown and saved. If you see an output limit error, retry from the summary tab. You can reuse the transcript.

When uploading a recording, you can enter the expected speaker count. Open **Speaker groups** in the transcript toolbar to compare expected and detected groups. Click a speaker label to rename the group or merge it into another speaker. Use the pencil beside a line to correct its text or change that line’s speaker.

<details><summary>Where your meetings, recordings, settings and models are stored</summary>

- Mac uses `~/Library/Application Support/Yogurt`.
- Windows uses `%APPDATA%\Yogurt`.
- Linux uses `~/.config/Yogurt`, or `$XDG_CONFIG_HOME/Yogurt` if set.

</details>

## FAQ

<details><summary><strong>What kind of computer do I need?</strong></summary>

<br>

> A Mac with Apple silicon and macOS 14.4 or newer, a 64-bit PC with Windows 10 (version 2004) or newer, or a 64-bit Linux computer with Ubuntu 22.04 or newer. Each needs at least 8 GB of memory. On a computer too slow to transcribe live, Yogurt Record transcribes each meeting right after it ends. On Windows and Linux, you connect your calendar with a private calendar link.

</details>

<details><summary><strong>Does Yogurt Record join my meetings?</strong></summary>

<br>

> No. Yogurt Record records your microphone and the sound playing on your computer. No bot joins the call, so let the other people on the call know you’re recording.

</details>

<details><summary><strong>Are recordings saved?</strong></summary>

<br>

> Recordings are saved by default. Screen video can be played from the meeting note. Saving recordings for future meetings can be turned off in Settings.

</details>

<details><summary><strong>Is Yogurt Record free?</strong></summary>

<br>

> Yes. Yogurt Record is free and open source under the MIT license. No account is needed.

</details>

<details><summary><strong>Does Yogurt Record work offline?</strong></summary>

<br>

> Yes. After a one-time model download, the default local settings let you transcribe and summarize on your computer without an internet connection.

</details>

<details><summary><strong>Does Yogurt Record train AI on my meetings? Can anyone at Yogurt Record read them?</strong></summary>

<br>

> No. Your recordings, transcripts and notes stay on your computer by default. If you enable an external model, the corresponding audio or summary input goes to the provider you configured. Screen video and its OCR context are used locally. The AI models run on your computer and don't learn from your meetings. Yogurt Record only goes online to download its models, check for updates and, if you add one, read your calendar link.

</details>

<details><summary><strong>Is Yogurt Record safe for confidential meetings?</strong></summary>

<br>

> Choose local models to keep recordings, transcripts and summaries on your computer. That makes it a good fit for client calls, therapy sessions, legal work and board meetings where audio can't go to a cloud service. You can also turn off saving audio in **Settings**, and Yogurt Record is open source, so anyone can check what it does. Follow your own rules on getting consent to record.

</details>

<details><summary><strong>How much memory do I need?</strong></summary>

<br>

> At least 8 GB. Yogurt Record checks your computer during setup and picks the best transcription and notes models it can run well. With 16 GB or more, Yogurt Record can usually run a larger notes model that writes better notes.

</details>

<details><summary><strong>Can I turn an existing recording into notes?</strong></summary>

<br>

> Yes. Use **Upload a file** for MP3, M4A, WAV or non-fragmented MP4 with a single AAC audio track. MP4 video is copied to the meeting on this device for playback, seeking and subtitles. Only the decoded audio goes to the selected speech model. Use **Attach original video** on an older audio import to restore a matching MP4 without transcribing again.

> With the external long-file model selected and a local speech model available, a temporary preview appears as the recording is decoded. The file model supplies the final text and speakers. The preview never replaces saved edits or makes another cloud request. **Reduce fillers** simplifies Chinese hesitations for reading and captions. Switch it off or enter **Edit transcript** to see the original wording.

> Summaries show section progress and a draft while the model writes. Compatible external providers stream the answer, with regular JSON supported for other endpoints. Reasoning stays private. Only a completed summary replaces the previous one.

</details>

<details><summary><strong>Can I ask questions across all my meetings?</strong></summary>

<br>

> Yes. Use **Ask** to ask about one meeting, a folder, or all your meetings at once, for example "what did we decide about pricing?". Answers point to the meetings they came from, and everything runs on your computer.

</details>

<details><summary><strong>How accurate is it compared to cloud transcription?</strong></summary>

<br>

> Yogurt Record uses NVIDIA's Parakeet for English and 24 other European languages, and Whisper for every other language, so accuracy is close to cloud transcription. Computers too slow for Parakeet get a smaller Whisper model, which makes more mistakes, especially outside English. You can add names and words to a custom vocabulary so they're spelled right.

</details>

<details><summary><strong>How much does setup download?</strong></summary>

<br>

> It depends on your computer. Yogurt Record sets up transcription first, then downloads the notes models selected for your computer. Recording works once setup finishes, and notes and questions work offline once the notes model is in.

</details>

<details><summary><strong>How do I connect my assistant app?</strong></summary>

<br>

> In **Settings → AI apps**, turn on access, copy the helper command, and add it as a local MCP server in your assistant app. Access is off by default. The app can read your meetings (including their calendar details: the event, and attendees' names and emails), notes and transcripts, but cannot change them. It may send what it reads to its own online model. Turn access off in Yogurt Record to stop further reads.

</details>

<details><summary><strong>Can other apps read my notes through MCP?</strong></summary>

<br>

> Access is off until you enable it in **Settings → AI apps**. Apps get read-only access to meetings (with their calendar event and attendees' names and emails), notes and transcripts. Mac and Linux use a socket in your profile folder with `0600` permissions, so only your user account can open it. Windows uses a named pipe with a new random name each launch, stored only in your profile folder. There is no per-app token, so any app running under your account can read while access is on. Settings shows connected apps by their self-reported names.

</details>

<details><summary><strong>Which AI models does Yogurt Record use?</strong></summary>

<br>

> Local transcription uses Parakeet TDT 0.6B v3 (NVIDIA, CC BY 4.0) for the languages it covers and Whisper for the rest. On supported Macs, Apple SpeechAnalyzer can supply live words. Local speaker grouping uses Nemotron 3 Diarization (NVIDIA, OpenMDW 1.1) on Apple silicon Macs, Windows x64 and Linux x86_64. These installers include the Nemotron helper. Yogurt Record downloads the model separately when speaker grouping is enabled. Builds without the Nemotron helper use the optional TitaNet Large (NVIDIA, CC BY 4.0) speaker model. Local summaries and answers use a Gemma 4, gpt-oss or Qwen3 model chosen for your hardware and run through llama.cpp.

</details>

<details><summary><strong>Which languages does Yogurt Record support?</strong></summary>

<br>

> **Spoken language** starts on **Auto** for new installations. You can choose a specific language in **Settings → Language**, or use the language menu on a note before or during recording.
>
> On Auto, you and the other side of the call can each speak your own language, and Yogurt Record follows along when someone switches languages mid-meeting. Summaries follow the meeting’s main language, or the one you pick in **Settings → Summary language**. Answers in Ask follow your question’s language. Settings also offers 32 app languages.

</details>

<details><summary><strong>Which call apps does Yogurt Record work with?</strong></summary>

<br>

> You can record calls in any app because Yogurt Record captures your microphone and system audio. Call detection covers Zoom, Teams and Meet. On Mac, Yogurt Record can also read their speaker names with Accessibility permission, when the call app shows who is speaking.

</details>

<details><summary><strong>How does Yogurt Record know a call has started?</strong></summary>

<br>

> It checks which apps are using your microphone. For browser calls, it also checks the tab title or a nearby calendar event with a call link. This triggers an offer to record; recording starts only when you choose to.

</details>

<details><summary><strong>How do I connect my calendar?</strong></summary>

<br>

> On Mac, allow Calendar access in Settings. Yogurt Record reads the calendars already on your computer and lets you choose which ones to show. You do not sign into a calendar account in Yogurt Record.

</details>

## Support

- [Help](docs/README.md)
- [Report a bug](https://github.com/YuuhangXie/yogurt-record/issues)

## Development

- [Build and run locally](docs/building.md)
- [Contributing](CONTRIBUTING.md)

---

Based on Yogurt by Frigade. [MIT license](LICENSE).
