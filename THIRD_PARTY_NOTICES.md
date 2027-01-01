# Third-party notices

[Project license](LICENSE) · [Desktop packaging](app/electron-builder.yml) · [Model catalog](catalog/catalog.json)

Yogurt Record builds on Yogurt by Frigade. The [MIT license](LICENSE) covers the project code. Dependencies, fonts, model weights, data and examples retain their respective terms. The links below preserve attribution and identify where to find the corresponding notices.

## Distributed components

The installer copies [license texts](app/resources/licenses/) into the application's `licenses` resources. Build outputs also contain generated `LICENSES.txt` files alongside the main and renderer bundles in `out/main` and `out/renderer`. Exact components vary by platform.

| Area | Components and notices |
| --- | --- |
| Interface and fonts | [Bricolage Grotesque](app/resources/licenses/BricolageGrotesque-OFL.txt) (OFL), [Base UI](app/resources/licenses/base-ui.txt), [Motion](app/resources/licenses/motion.txt), [Hugeicons](app/resources/licenses/hugeicons.txt) and [@animate-ui/react](app/resources/licenses/animate-ui.txt). The latter carries an additional Commons Clause restriction. |
| Speech and activity detection | [whisper.cpp and ggml](app/resources/licenses/whisper.cpp-MIT.txt), [Silero VAD](app/resources/licenses/silero-vad-MIT.txt), [cpp-httplib](app/resources/licenses/cpp-httplib-MIT.txt) and [nlohmann/json](app/resources/licenses/nlohmann-json-MIT.txt). The speech helper build stages a Silero VAD model. |
| Audio | [libopus](app/resources/licenses/opus-BSD.txt), [ogg crate](app/resources/licenses/ogg-crate-BSD.txt) and [webrtcaec3.js](app/resources/licenses/webrtcaec3.js-BSD-Apache.txt) for echo cancellation |
| Speaker separation | [sherpa-onnx](app/resources/licenses/sherpa-onnx-Apache-2.0.txt) (Apache-2.0), [ONNX Runtime](app/resources/licenses/onnxruntime-MIT.txt) (MIT) and the NVIDIA NeMo-Speech.cpp helper. Its packaged notices are under `bin/nemotron/share/licenses/`. |
| Screen text | [Tesseract.js](https://github.com/naptha/tesseract.js) and [English and Simplified Chinese data](app/resources/licenses/tesseract-screen-ocr.txt), Apache-2.0. [Language data packaging](https://github.com/naptha/tessdata) |
| Calendar | [ical.js](app/resources/licenses/ical.js-MPL-2.0.txt), MPL-2.0 |
| macOS updates | Sparkle, MIT and accompanying notices in the packaged `licenses/Sparkle.txt` |
| Windows and Linux | [NVIDIA CUDA runtime](app/resources/licenses/NVIDIA-CUDA-runtime.txt) in applicable node-llama-cpp backends and the [web2 word list](app/resources/licenses/web2-words.txt) |

## Separately downloaded models

The app downloads the larger speech, language, embedding and speaker models as needed. The [catalog](catalog/catalog.json), [license metadata](catalog/licenses.json) and [Nemotron descriptor](app/src/main/voices/nemotron-model.json) identify the resources selected by the application.

- **Whisper** speech recognition weights use the MIT license.
- **Parakeet TDT 0.6B v3** by [NVIDIA](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), CC BY 4.0. The app uses converted weights from [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF), converted for whisper.cpp and quantized to 8 bits (GGML q8_0). [Full credit and license](app/resources/licenses/parakeet-tdt-0.6b-v3-CC-BY-4.0.txt)
- **TitaNet Large** by [NVIDIA](https://huggingface.co/nvidia/speakerverification_en_titanet_large), CC BY 4.0. The app uses converted weights in ONNX format from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). [Full credit and license](app/resources/licenses/titanet-large-CC-BY-4.0.txt)
- **Nemotron 3 Diarization** by [NVIDIA](https://huggingface.co/nvidia/Nemotron-3-Diarization), publisher's Q8_0 GGUF, [OpenMDW License 1.1](https://openmdw.ai/license/1-1/).
- **Gemma 4** (E2B, E4B and 26B A4B), **Qwen3 1.7B** and **gpt-oss** (20B and 120B) are listed under Apache-2.0 in the model catalog.
- **EmbeddingGemma 300M** is provided under and subject to the [Gemma Terms of Use](https://ai.google.dev/gemma/terms).

## Samples and integrations

- [Bundled speech sample](app/resources/speed/README.txt) — source, transformation and hashes for the public-domain inaugural address excerpt.
- [Desktop test recordings](app/e2e/fixtures/README.md) — LibriVox narrators, source files, editing and checksums.
- [Swift interoperability fixtures](ios/Fixtures/README.md) — reference publications, revisions and attribution.
- [MCP launcher license](integrations/mcp/LICENSE) — separate notice for the optional launcher.
