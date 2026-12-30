import { createHash, createPublicKey, sign, verify } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, lstat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [directory, tag] = process.argv.slice(2)
const { YOGURT_RELEASE_MANIFEST_KEY: privateKey, GITHUB_REPOSITORY: repository } = process.env
if (!/^v\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(tag) || !privateKey || !repository) throw new Error('Missing release manifest inputs')

// Keep the manifest, checksums and upload list identical. A signing option
// controls platform-specific metadata, never whether a desktop is published.
const windows = 'Yogurt-windows-x64.exe'
const linux = 'Yogurt-linux-x86_64.AppImage'
const setup = 'Yogurt-windows-x64-setup.exe'
const names = [windows, linux, 'latest-linux.yml', 'Yogurt-mac-arm64.dmg', 'Yogurt-mac-arm64.zip', 'sparkle.xml', 'sparkle-github.xml']
const signWindows = process.env.SIGN_WINDOWS === 'true'
const signedMacStable = process.env.NOTARIZE_MAC === 'true' && !tag.includes('-beta.')
if (signWindows) names.push(setup, 'latest.yml')
if (signedMacStable) names.push('latest-mac.yml')

const assets = []
for (const name of names) {
  const file = join(directory, name)
  const info = await lstat(file)
  if (!info.isFile() || !info.size) throw new Error('Missing or empty release asset: ' + name)
  const hash = createHash('sha256')
  const appImageHash = name === linux ? createHash('sha512') : null
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk)
    appImageHash?.update(chunk)
  }
  if (appImageHash) {
    const feed = (await readFile(join(directory, 'latest-linux.yml'), 'utf8')).split(/\r?\n/)
    for (const line of [`version: ${tag.slice(1)}`, `path: ${linux}`, `sha512: ${appImageHash.digest('base64')}`]) {
      if (!feed.includes(line)) throw new Error('Linux update feed does not match AppImage: ' + line.split(':')[0])
    }
  }
  assets.push({ name, size: info.size, sha256: hash.digest('hex') })
}
if (signWindows) {
  const digest = name => assets.find(asset => asset.name === name).sha256
  if (digest(setup) !== digest(windows) || !(await readFile(join(directory, 'latest.yml'), 'utf8')).includes(windows)) {
    throw new Error('Windows installer and update feed do not match')
  }
}
if (signedMacStable && !(await readFile(join(directory, 'latest-mac.yml'), 'utf8')).includes('Yogurt-mac-arm64.zip')) {
  throw new Error('Missing Mac archive in update feed')
}
const payload = JSON.stringify({ repository: `https://github.com/${repository}`, version: tag.slice(1), assets })
const signature = sign(null, Buffer.from(payload), privateKey)
const { publicKey } = JSON.parse(await readFile(new URL('../src/main/release-public-key.json', import.meta.url), 'utf8'))
const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' })
if (!verify(null, Buffer.from(payload), key, signature)) throw new Error('Release manifest key does not match the application')
await writeFile(join(directory, 'update-manifest.json'), JSON.stringify({ payload, signature: signature.toString('base64') }) + '\n')
await writeFile(join(directory, 'SHA256SUMS.txt'), assets.map(a => `${a.sha256}  ${a.name}\n`).join(''))
