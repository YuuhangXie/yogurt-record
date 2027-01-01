# Desktop architecture

[Documentation](README.md) · [Build and test](building.md) · [Contributing](../CONTRIBUTING.md)

Start with [the main process](../app/src/main/index.ts). It wires the meeting lifecycle to capture, storage, transcription, notes and search. Follow a feature into its module before changing shared state.

## Follow one meeting

```mermaid
flowchart LR
  A["Mic and meeting audio"] --> C["Capture"]
  B["Imported file"] --> D["Decode audio"]
  C --> E["Meeting media"]
  D --> E
  C --> F["Live preview"]
  D --> F
  E --> G["Final transcription"]
  G --> H["Speaker groups and edits"]
  H --> I["Local meeting database"]
  I --> J["Notes and summary"]
  I --> K["Search and Ask"]
  I --> L["Document and SRT export"]
  E --> M["Playback and video export"]
```

The preview is temporary. The stored transcript is the source for later editing, indexing and export. The diagram shows the data dependencies. Processing may overlap, and individual stages can run again.

## Where to start

| Area | Entry points | Boundary to check |
| --- | --- | --- |
| Desktop window | [Screens](../app/src/renderer/src/screens/), [components](../app/src/renderer/src/components/), [preload bridge](../app/src/preload/index.ts) | Expose a narrow API through preload. Validate input in the main process. |
| Shared contracts | [Types](../app/src/shared/types.ts), [platforms](../app/src/shared/platform.ts), [locales](../app/src/shared/locales/) | Keep renderer and main-process capability checks consistent. |
| Start, pause and stop | [Meeting lifecycle](../app/src/main/meeting.ts), [capture](../app/src/main/capture.ts), [native programs](../app/native/) | Check audio clocks, mute state and final writes separately for each track. |
| Screen and file input | [Screen capture](../app/src/main/screenRecording.ts), [Windows audio scope](../app/src/main/screenAudio.ts), [import](../app/src/main/audioUpload.ts), [video staging](../app/src/main/importVideo.ts) | The selected picture and the audio source are separate choices. An import can have a local video copy and a derived audio track. |
| Speech | [Local ASR](../app/src/main/asr/), [saved transcription](../app/src/main/savedTranscription.ts), [external providers](../app/src/main/modelProviders/) | Trace live preview, import preview and final transcript independently. Check cancellation and silence handling. |
| Speaker and text changes | [Voice grouping](../app/src/main/voices/regroup.ts), [edit types](../app/src/shared/transcriptEdits.ts), [reconciliation](../app/src/main/reconcileTranscript.ts) | Preserve manual assignments and unmatched edited passages. Keep reading-only filler reduction out of stored text. |
| Storage and migration | [SQLite store](../app/src/main/store.ts), [paths](../app/src/main/paths.ts), [backup](../app/src/main/backup.ts) | Media lives on disk, separately from database rows. Exercise an older backup and repeated imports after a schema change. |
| Summaries | [Note queue](../app/src/main/notes/index.ts), [prompt and sections](../app/src/main/notes/enhance.ts), [local engine](../app/src/engine/worker.ts), [external text](../app/src/main/modelProviders/summary.ts) | Keep drafts separate from the previous completed summary. Only the local path can add sampled screen text. |
| Search and Ask | [Library](../app/src/main/library/), [scope selection](../app/src/shared/askContext.ts) | Verify meeting and folder scope, dates, names and citations. Review what leaves the computer for external Ask. |
| Sharing and integrations | [File export](../app/src/main/meetingFiles.ts), [video export](../app/src/main/videoExport.ts), [MCP server](../app/src/main/mcp/server.ts) | A read operation can disclose meeting data. Mutations and recording commands need separate authorization. |
| Runtime updates | [Model catalog](../catalog/catalog.json), [downloads](../app/src/main/modelDownloadSources.ts), [app updates](../app/src/main/updates.ts), [packaging](../app/electron-builder.yml) | App feeds, model mirrors and inference endpoints have distinct settings and validation. |

## Debugging by symptom

- **A line appears twice.** Compare the two recorded tracks, then inspect [echo detection](../app/src/main/asr/echoDetect.ts), [overlap removal](../app/src/shared/transcriptCopies.ts) and how the view switches from a draft to saved lines. Reproduce with [two public voice samples](../app/e2e/fixtures/README.md).
- **An edit disappears after a new pass.** Start with [transcript replacement tests](../app/test/transcriptReplacement.test.ts). Check split and merged segments, hidden lines and independent time boundaries on the two tracks.
- **A summary is slow or empty.** Check waiting for the text model, section processing, the provider stream and the final save separately. [Provider tests](../app/test/modelProviders.test.ts) cover synthetic responses. Do not log private prompts or tokens.
- **A platform feature is missing.** Compare [the native build](../app/scripts/native.mjs), platform capabilities, packaging resources and the actual permissions. A fake desktop test verifies the UI state. A real device is still needed to check hardware behavior.

For data handling and retention, see [Privacy and backup](guide.en.md#privacy-and-backup). For release-only issues, see [the release workflow](releases.md).
