import { createPublicKey, verify } from 'node:crypto'
import { projectRepository } from '../shared/project'
import { publicKey } from './release-public-key.json'

const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' })
export const releaseDigest = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
export const releaseSize = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

export function readReleaseManifest(value: unknown, asset: string, trustedKey = key) {
  const envelope = value as { payload?: unknown; signature?: unknown } | null
  if (!envelope || typeof envelope.payload !== 'string' || envelope.payload.length > 16384
    || typeof envelope.signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature)
    || !verify(null, Buffer.from(envelope.payload), trustedKey, Buffer.from(envelope.signature, 'base64'))) {
    throw new Error('Invalid release manifest signature')
  }
  const manifest = JSON.parse(envelope.payload)
  if (manifest.repository !== projectRepository || typeof manifest.version !== 'string' || !Array.isArray(manifest.assets)) {
    throw new Error('Invalid release manifest')
  }
  const file = manifest.assets.find((entry: { name?: unknown } | null) => entry?.name === asset)
  if (!releaseDigest(file?.sha256) || !releaseSize(file?.size)) throw new Error('Missing installer in release manifest')
  return { version: manifest.version as string, sha256: file.sha256 as string, size: file.size as number }
}
