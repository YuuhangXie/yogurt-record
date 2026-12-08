import { generateKeyPairSync, sign } from 'node:crypto'
import { expect, it } from 'vitest'
import { readReleaseManifest } from '../src/main/releaseManifest'
import { normalizeUpdateMirror } from '../src/main/updateReleases'
import { projectRepository } from '../src/shared/project'

it('verifies only the signed installer metadata for this repository and requested platform', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const name = 'Yogurt-windows-x64.exe', sha256 = 'a'.repeat(64), size = 123
  const payloadFor = (repository = projectRepository) => JSON.stringify({ repository, version: '0.4.0-beta.9', assets: [{ name, size, sha256 }] })
  const envelope = (payload: string) => ({ payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') })
  const signed = envelope(payloadFor())
  expect(readReleaseManifest(signed, name, publicKey)).toEqual({ version: '0.4.0-beta.9', sha256, size })
  expect(() => readReleaseManifest({ ...signed, payload: signed.payload.replace('123', '456') }, name, publicKey)).toThrow('signature')
  expect(() => readReleaseManifest(envelope(payloadFor('https://github.com/another/project')), name, publicKey)).toThrow('manifest')
  expect(() => readReleaseManifest(signed, 'Yogurt-mac-arm64.dmg', publicKey)).toThrow('Missing installer')
  expect(normalizeUpdateMirror(' https://example.com/releases ')).toBe('https://example.com/releases/')
  expect(() => normalizeUpdateMirror('https://user:pass@example.com')).toThrow('Invalid')
  expect(() => normalizeUpdateMirror('http://example.com')).toThrow('Invalid')
})
