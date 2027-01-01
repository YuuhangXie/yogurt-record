# Desktop test audio

[Desktop test suite](../) · [Build instructions](../../../docs/building.md) · [Third-party notices](../../../THIRD_PARTY_NOTICES.md)

These two public-domain LibriVox recordings simulate different speakers. Each checked-in file is 16.5 seconds of mono, 16 kHz, 16-bit PCM WAV. Use these fixtures or similarly licensed synthetic samples in tests. Keep real meetings out of the repository.

## Sources and credits

| File | Reader | Source |
| --- | --- | --- |
| [meeting-me.wav](meeting-me.wav) | Moira Fogarty | Sun Tzu, *The Art of War*, translated by Lionel Giles, chapters 1–2. [LibriVox catalog](https://librivox.org/the-art-of-war-by-sun-tzu/) · [Source MP3](https://archive.org/download/art_of_war_librivox/art_of_war_01-02_sun_tzu_64kb.mp3) |
| [meeting-them.wav](meeting-them.wav) | Denny Sayers | *Rock A Bye Library: A Book of Fables*, section 1. [LibriVox catalog](https://librivox.org/rock-a-bye-library-a-book-of-fables-author-unknown/) · [Source MP3](https://archive.org/download/rockabye_library_ds_librivox/rockabyelibrary_01_anonymous_64kb.mp3) |

## Timing

For each source, the initial clip starts at 00:40. Use a working directory outside the checkout and set `mp3` and `wav` to the source and intermediate filenames.

```sh
ffmpeg -ss 40 -t 16.5 -i "$mp3" -ac 1 -ar 16000 -c:a pcm_s16le -map_metadata -1 -fflags +bitexact "$wav"
```

The resulting intermediate clip still needs the following edits. Place the indicated speech on a silent 16.5-second timeline. Fade each excerpt in and out over 20 ms. The alternating turns match the [fake transcriber](../../src/main/asr/fake.ts) and prevent a spurious remote turn at 00:00.

| Track | Excerpt in the cut clip | Position in the fixture |
| --- | --- | --- |
| me | 0.0–3.5 s | 0.5–4.0 s |
| them | 2.5–6.0 s | 5.2–8.7 s |
| me | 5.0–6.9 s | 10.5–12.4 s |
| them | 7.0–8.5 s | 13.3–14.8 s |

## SHA-256 reference

| File | SHA-256 |
| --- | --- |
| Art of War source MP3 | `6cb289fa9a13cfc94b18e8a89159da687c60db88c2b6377311f9bc5664d5492f` |
| Rock A Bye Library source MP3 | `fc473fa2f0da8fbd5beed7c2155baf0afc09ad19fd6c12f3063ecdb24f1f40ff` |
| meeting-me.wav | `7403c33387b89971700f682745f130b97a10078e37b8d8296f77334b9f4499bd` |
| meeting-them.wav | `7ebfac1369856a44ca285a1e84bfa571684cc083294aa9ebd047bdad9dd1a2f6` |

The application uses a separate [public speech sample](../../resources/speed/README.txt) for speed and provider connection checks.
