import { createHash, createPublicKey, sign, verify } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [directory, tag] = process.argv.slice(2)
const { YOGURT_RELEASE_MANIFEST_KEY: privateKey, GITHUB_REPOSITORY: repository } = process.env
if (!/^v\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(tag) || !privateKey || !repository) throw new Error('Missing release manifest inputs')

const assets = []
const names = ['Yogurt-windows-x64.exe']
if (process.env.INCLUDE_MAC !== 'false') names.push('Yogurt-mac-arm64.dmg', 'Yogurt-mac-arm64.zip', 'sparkle.xml', 'sparkle-github.xml')
for (const name of names) {
  const file = join(directory, name)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  assets.push({ name, size: (await stat(file)).size, sha256: hash.digest('hex') })
}
const payload = JSON.stringify({ repository: `https://github.com/${repository}`, version: tag.slice(1), assets })
const signature = sign(null, Buffer.from(payload), privateKey)
const { publicKey } = JSON.parse(await readFile(new URL('../src/main/release-public-key.json', import.meta.url), 'utf8'))
const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' })
if (!verify(null, Buffer.from(payload), key, signature)) throw new Error('Release manifest key does not match the application')
await writeFile(join(directory, 'update-manifest.json'), JSON.stringify({ payload, signature: signature.toString('base64') }) + '\n')
