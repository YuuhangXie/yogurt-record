import { createPrivateKey, createPublicKey } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sparkleSDK } from './sparkle-pack.mjs'

const [dir, tag] = process.argv.slice(2)
const { GITHUB_REPOSITORY: repository, YOGURT_RELEASE_MANIFEST_KEY: releaseKey } = process.env
if (!/^v\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(tag) || !/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !releaseKey) {
  throw new Error('Missing Sparkle signing inputs')
}

const zip = 'Yogurt-mac-arm64.zip'
const plist = join(dir, 'mac-arm64', 'Yogurt Record.app', 'Contents', 'Info.plist')
const plistValue = key => execFileSync('plutil', ['-extract', key, 'raw', plist], { encoding: 'utf8' }).trim()
const build = plistValue('CFBundleVersion')
const bundleId = plistValue('CFBundleIdentifier')
if (!/^[1-9]\d*$/.test(build) || bundleId !== 'so.yogurt.app') throw new Error('Invalid Sparkle bundle metadata')

const signer = createPrivateKey(releaseKey)
const rawPublic = createPublicKey(signer).export({ format: 'jwk' }).x
const { publicKey } = JSON.parse(await readFile(new URL('../src/main/release-public-key.json', import.meta.url), 'utf8'))
if (createPublicKey(signer).export({ format: 'der', type: 'spki' }).toString('base64') !== publicKey
  || Buffer.from(rawPublic, 'base64url').toString('base64') !== plistValue('SUPublicEDKey')) {
  throw new Error('Sparkle signing key does not match the application')
}

const seed = Buffer.from(signer.export({ format: 'jwk' }).d, 'base64url')
const sdk = await sparkleSDK()
function signUpdate(path) {
  return execFileSync(join(sdk, 'bin/sign_update'), ['--ed-key-file', '-', '-p', path], {
    input: seed.toString('base64') + '\n', encoding: 'utf8',
  }).trim()
}
const path = join(dir, zip)
const signature = signUpdate(path)
if (!/^[A-Za-z0-9+/]{86}==$/.test(signature)) throw new Error('Invalid Sparkle archive signature')
const { size } = await stat(path)
for (const [name, url] of [
  ['sparkle.xml', zip],
  ['sparkle-github.xml', `https://github.com/${repository}/releases/download/${tag}/${zip}`],
]) {
  const file = join(dir, name)
  await writeFile(file, `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Yogurt Record</title>
    <sparkle:bundleIdentifier>${bundleId}</sparkle:bundleIdentifier>
    <item>
      <title>Yogurt Record ${tag.slice(1)}</title>
      <sparkle:version>${build}</sparkle:version>
      <sparkle:shortVersionString>${tag.slice(1)}</sparkle:shortVersionString>
      <enclosure url="${url}" sparkle:edSignature="${signature}" length="${size}" type="application/octet-stream"/>
    </item>
  </channel>
</rss>
`)
  signUpdate(file)
}
