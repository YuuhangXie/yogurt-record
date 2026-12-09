import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { linkSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const prefix = 'local:v1:'
const algorithm = 'aes-256-gcm'
const keyBytes = 32
const nonceBytes = 12
const tagBytes = 16

export const isLocalSecret = (value: string | undefined) => typeof value === 'string' && value.startsWith(prefix)

/** Protects settings exports and other OS users. An app running as the same OS user can read the profile key. */
export function localSecrets(settingsFile: string) {
  const path = join(dirname(settingsFile), 'credentials.key')
  const read = () => {
    const key = readFileSync(path)
    if (key.length !== keyBytes) throw new Error('Invalid local credentials key')
    return key
  }
  const keyForWrite = () => {
    try { return read() } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const key = randomBytes(keyBytes)
    const temporary = `${path}.${randomUUID()}.tmp`
    try {
      writeFileSync(temporary, key, { flag: 'wx', mode: 0o600, flush: true })
      // Publish a complete key without overwriting another process's key.
      linkSync(temporary, path)
      return key
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      return read()
    } finally {
      rmSync(temporary, { force: true })
    }
  }
  return {
    prepare() { keyForWrite() },
    seal(value: string) {
      const nonce = randomBytes(nonceBytes)
      const cipher = createCipheriv(algorithm, keyForWrite(), nonce, { authTagLength: tagBytes })
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      return prefix + Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url')
    },
    open(value: string) {
      if (!isLocalSecret(value)) throw new Error('Saved credential must be entered again')
      const data = Buffer.from(value.slice(prefix.length), 'base64url')
      if (data.length < nonceBytes + tagBytes) throw new Error('Invalid local credential')
      const decipher = createDecipheriv(algorithm, read(), data.subarray(0, nonceBytes), { authTagLength: tagBytes })
      decipher.setAuthTag(data.subarray(nonceBytes, nonceBytes + tagBytes))
      return Buffer.concat([decipher.update(data.subarray(nonceBytes + tagBytes)), decipher.final()]).toString('utf8')
    },
  }
}
