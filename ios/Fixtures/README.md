# Shared interoperability fixtures

[Swift targets](../README.md) · [Desktop tests](../../app/test/) · [Third-party notices](../../THIRD_PARTY_NOTICES.md)

The Swift and TypeScript suites read the same published reference data. Keep these files independent of real accounts, installations and device sessions.

| Fixture | Readers | Purpose |
| --- | --- | --- |
| [cpace-ristretto255-vectors.json](cpace-ristretto255-vectors.json) | [Desktop CPace tests](../../app/test/companionCpace.test.ts) and YogurtKit | Published CPace examples and expected input handling |
| [noise-kk-vectors.json](noise-kk-vectors.json) | [Desktop Noise tests](../../app/test/companionNoise.test.ts) and [Swift tests](../YogurtKit/Tests/YogurtKitTests/NoiseTests.swift) | Shared Noise message examples |
| [noise-low-order-points.json](noise-low-order-points.json) | The same Noise suites | Input rejection cases attributed inside the fixture to libsodium |

## Provenance

- **CPace** comes from [draft-irtf-cfrg-cpace-21, Appendix B.3](https://www.ietf.org/archive/id/draft-irtf-cfrg-cpace-21.txt), April 2026. Its BASE64 JSON sections B.3.1.1, B.3.9 and B.3.11.1 were decoded and checked against the published hexadecimal listings. The file retains the `ISK_IR` and `ISK_SY` labels. IETF Trust terms apply, including BCP 78 and the Revised BSD license for code components.
- **Noise KK** uses the `Noise_KK_25519_ChaChaPoly_BLAKE2b` entries from [cacophony](https://github.com/haskell-cryptography/cacophony/blob/8ee9d41e34a1a596cfa3ab12aa4069ff87dc1247/vectors/cacophony.txt) (public domain, The Unlicense) and [snow](https://github.com/mcginty/snow/blob/8ac60f51cfe3e010c84f0a454cc575ad9204fa12/tests/vectors/snow.txt) (Apache-2.0 under the project's Apache-2.0/MIT choice). Entries retain the published values, omit empty `psks` fields and include a `source` label.

When updating a reference, keep its upstream revision, terms and transformation history with the fixture. Run the [Swift package checks](../README.md#run-checks-on-a-mac) and `pnpm -C app exec vitest run test/companionCpace.test.ts test/companionNoise.test.ts` from the repository root to verify compatibility.
