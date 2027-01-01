# Using Yogurt Record

[English home](../README.en.md) · [中文文档](README.md) · [Latest stable release](https://github.com/YuuhangXie/yogurt-record/releases/latest) · [Build from source](building.md)

You can record without inviting a bot or signing in. Tell everyone what you plan to record and get the necessary permission. Start with a short, non-sensitive recording to check both audio sources.

## Install and update

Use a computer with at least 8 GB of RAM. Download a package from the [release page](https://github.com/YuuhangXie/yogurt-record/releases/latest). Compare the output of the command in the table with the entry for that file in the same release's `SHA256SUMS.txt`. Stop if it differs.

| Platform | Check from the download directory | Install |
| --- | --- | --- |
| Windows 10 version 2004 or newer, x64 | `Get-FileHash .\Yogurt-windows-x64.exe -Algorithm SHA256` in PowerShell | The current EXE has no Windows publisher signature. Choose separate app and model locations if needed. |
| Apple silicon, macOS 14.4 or newer | `shasum -a 256 Yogurt-mac-arm64.dmg` | Drag the app to Applications, eject the image and launch from Applications. Check each release for signing and notarization details. |
| Linux x86_64, Ubuntu 22.04 or compatible | `sha256sum Yogurt-linux-x86_64.AppImage` | Run `chmod +x Yogurt-linux-x86_64.AppImage` and launch `./Yogurt-linux-x86_64.AppImage` from a writable folder. |

On macOS, **Microphone** covers your voice. **Screen & System Audio Recording** covers the call and, when authorized, video. Accessibility enables supported meeting controls and speaker names. Calendar and notifications are optional. Windows and Linux accept private calendar links. Keep those links confidential.

Linux needs PulseAudio or compatible PipeWire. If startup reports a missing FUSE 2 library, check `libfuse2` on Ubuntu 22.04 or `libfuse2t64` on 24.04. If your Bluetooth headset switches to hands-free mode and the call drops audio, try the computer's built-in microphone with headset output.

Look under **Settings → General → Updates**. Stable receives stable releases. Beta includes newer stable and beta releases. Switching channels does not downgrade an installed version. Finish recording before choosing **Restart to update**. Windows checks a signed manifest, macOS uses Sparkle, and Linux updates require a writable AppImage. Preview artifacts from Actions have updates disabled.

## Record a meeting

1. Open **Settings → Recording & notes**. Choose whether to record the microphone, then choose **During the call**, **After the call** or **Manually** for transcription. A hardware speed check may defer local transcription until the call ends.
2. Click **Record** for audio. On Windows and macOS you can also use **Record screen or window** from the adjacent menu. Select the video and check the audio separately.
3. On Windows build 20348 or newer, **Selected app only** captures a process and its children. That may include other browser tabs and miss a separate audio process. Use **Test audio for 5 seconds**, then **Listen**. This test creates no meeting and runs no speech model.
4. Count people who will speak, including yourself if appropriate. For a listening-only session, turn **Record microphone** off in Yogurt Record. If system audio is also off, there will be no speech to transcribe.
5. Stop and let the app finish saving. Resuming from an existing note adds audio only. Start a new screen recording if you need a new video.

For optional prompts enable **Settings → Notifications → Detect meetings automatically**. Detection depends on the call app, microphone activity, visible controls or calendar information. Confirm that recording actually started before relying on it.

## Import and playback

Choose **Upload a file**, confirm the title, time and speaker count, then start. The app accepts MP3, M4A, WAV and non-fragmented MP4 with a single AAC audio track. Each file may be up to 8 GiB and contain up to 24 hours of decoded audio. Providers can impose smaller limits.

MP4 imports with video keep a local copy. Allow extra disk space for that copy, audio and temporary files. **Watch recording** lets you seek and view timed captions. For older audio imports that offer **Attach original video**, select the original MP4. It must have video and one audio track matching the saved duration within 1.5 seconds. Check sync near both ends. Attaching a file does not run transcription again.

## Transcripts and speakers

Live text and import previews may change. If you configured an external long-file model and a local speech model is available, the app can show an in-memory preview during decoding without a second cloud transcription request. Wait for the final transcript before proofreading.

| What needs fixing | Action in **Transcript → Edit transcript** |
| --- | --- |
| A word or number | Play the timestamp to hear just that segment. Edit and save the words. |
| One line belongs to someone else | Click the speaker, choose the correct person and **Only this segment**. |
| All lines have a placeholder name | Rename the speaker group. |
| Two labels belong to one person | Listen to a few lines, then merge all segments into the existing group. |

For extensive errors, keep the audio, enable **Settings → Beta → Tell speakers apart** and wait for the local model. This setting is independent of the update channel. Save the expected count under **Speaker groups**, then **Preview new groups**. Listen to uncertain lines, uncheck unwanted changes and apply the selection. Manual assignments and text survive regrouping. Undo is available in the current session.

**Reduce fillers** simplifies some Chinese hesitations for reading and playback captions. Editing shows the original words. **Transcribe again** reruns speech recognition and attempts to carry edits across. Passages that cannot be matched reliably can retain their old wording. Back up important work first.

## Summaries and questions

Add context in **My notes**. In **Summary**, watch the draft as it is written. Long meetings may be summarized in sections first. Streaming depends on the provider. Reasoning can delay visible output. Only a completed summary replaces an earlier one.

Ask about one meeting, a folder or all meetings. Include a name, date or phrase from the transcript. Follow the sources back to the original conversation, especially for commitments and figures.

Use **Share** for Word, Markdown, plain text or SRT subtitles. **Export MP4** lets you choose available audio tracks. Local H.264 encoding is required, plus AAC when exporting audio. Export subtitles separately.

## Organize your library

A meeting can belong to several folders. Deleting a folder leaves its meetings in the library. To compare decisions, pick that folder as the scope in Ask.

Under **Settings → Storage & backup**, Granola import accepts an account connection, a supported API key or an exported CSV. Choose a CSV containing transcripts if you need them. **Save a copy of each meeting to a folder** updates a Markdown copy and can include audio. Changes to that copy do not flow back into the app. Make separate copies of any edits you want to keep. Deleting a meeting does not remove independently exported files.

## Choose models

Open **Settings → Recording & notes → Model providers**. Transcription, summary and Ask default to local models. For offline use, let the speech and text models finish downloading before disconnecting. Each task has its own external API setting.

- **Speech** accepts a DashScope-compatible HTTPS workspace origin and API key. Set the short-file model first. Real-time and long-file models are optional. Test each addition and save it. Connection tests use a [public sample](../app/resources/speed/README.txt).
- **Text tasks** use an OpenAI-compatible chat completions API. Set the base address, model ID and any required key. The app appends `/chat/completions` if needed. Use HTTPS, or HTTP on loopback for a local text server.
- **Downloads** can try HF-Mirror if Hugging Face is unavailable. Change **Model download source** under General. The app update mirror is independent.

| Example speech model ID | Route |
| --- | --- |
| `qwen-audio-3.1-asr-flash` | Processes saved audio in overlapping chunks. |
| `qwen-audio-3.1-asr-flash-streaming` | Enables live preview with **During the call**. |
| `qwen-audio-3.1-asr-flash-filetrans` | Preferred for recordings up to two hours when at least five minutes long or the expected speaker count is at least two. Uses temporary provider storage. |

Tests, previews, final passes and retries may incur provider charges. The official DeepSeek V4 integration retains thinking mode and can retry a truncated step once with more output space. The app displays the answer, excluding reasoning.

## Privacy and backup

Local models process meetings on this computer. Model and update downloads still use network services. External transcription sends audio. External summaries send the transcript, notes and meeting context. Screen text from sampled frames can inform local summaries of app recordings. Imported video and externally generated summaries skip this OCR step. External Ask retrieves locally and sends questions, recent conversation and relevant meeting content to the configured endpoint.

[AI app access](../integrations/mcp/README.md) is optional. Any client able to use that local connection under your OS account may read meetings while access is on. It may pass results to another service. Changes require a second switch. Also check calendar links, imports and exports to shared or synchronized folders.

| Platform | Default profile |
| --- | --- |
| Windows | `%APPDATA%\Yogurt` |
| macOS | `~/Library/Application Support/Yogurt` |
| Linux | `$XDG_CONFIG_HOME/Yogurt` or `~/.config/Yogurt` |

The profile holds `yogurt.db`, `meetings/`, settings, logs and normally the models. Local credential protection uses a key in the same profile. Programs running under your account could access both. Keep the profile private.

Finish recording and save your edits. In **Settings → Storage & backup → Backup**, choose **Export backup**. Keep the ZIP private. On the destination, choose **Import notes** in the same section. Missing meetings and saved media are added. Existing meetings are skipped. Trash, downloaded models and provider credentials are excluded. Check a corrected transcript and play a recording before removing the old installation.

Turning off **Save audio recordings** affects future meetings. Removing a recording can also remove its stored video. Meetings in Trash are retained for 30 days. Uninstalling the app leaves its profile and separate exports behind.

## Troubleshooting

- **No live preview** — Check the input, timing, model readiness and real-time API setting. A disconnected live preview can leave recording active.
- **File rejected** — Check the source audio, storage, container and audio tracks. Keep the original. An explicit no-speech response for a silent chunk can be skipped. Other HTTP 400 responses may indicate an incompatible request.
- **No summary or answer** — Check that the transcript has words. Test the text provider separately. Retry the summary from the existing transcript. For Ask, search for an exact phrase and narrow the scope.
- **Still stuck** — [Report the smallest reproducible case](../CONTRIBUTING.md#report-a-problem). Redact excerpts from `logs/main.log` or `logs/main.old.log`. Keep recordings, transcripts, backups, keys and private calendar URLs out of public issues.
