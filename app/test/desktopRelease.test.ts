import { spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readReleaseManifest } from '../src/main/releaseManifest'
import { projectRepository } from '../src/shared/project'

const windows = 'Yogurt-windows-x64.exe', linux = 'Yogurt-linux-x86_64.AppImage', mac = 'Yogurt-mac-arm64.dmg'
const setup = 'Yogurt-windows-x64-setup.exe', zip = 'Yogurt-mac-arm64.zip'
const base = [windows, mac, zip, linux, 'latest-linux.yml', 'sparkle.xml', 'sparkle-github.xml']

// Exercise the release script with a disposable key and synthetic files. The real
// release key stays in Actions, and this fixture never writes to the checkout.
function fixture(version: string) {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-release-'))
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const script = join(dir, 'scripts/sign-update-manifest.mjs')
  mkdirSync(join(dir, 'scripts'))
  mkdirSync(join(dir, 'src/main'), { recursive: true })
  copyFileSync(join(__dirname, '../scripts/sign-update-manifest.mjs'), script)
  writeFileSync(join(dir, 'src/main/release-public-key.json'), JSON.stringify({
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  }))
  const write = (name: string, text: string) => writeFileSync(join(dir, name), text)
  for (const name of base) write(name, name)
  write('latest-linux.yml', ['version: ' + version, 'path: ' + linux, 'sha512: ' + createHash('sha512').update(linux).digest('base64')].join('\n'))
  write(setup, windows)
  write('latest.yml', windows)
  write('latest-mac.yml', zip)
  const run = (signWindows = false, notarizeMac = false) => spawnSync(process.execPath, [script, dir, 'v' + version], {
    encoding: 'utf8', env: {
      ...process.env, GITHUB_REPOSITORY: projectRepository.split('github.com/')[1],
      YOGURT_RELEASE_MANIFEST_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      SIGN_WINDOWS: String(signWindows), NOTARIZE_MAC: String(notarizeMac),
    },
  })
  return { dir, run, publicKey, write, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

it.each([
  ['1.2.3-beta.1', false, false],
  ['1.2.3-beta.1', false, true],
  ['1.2.3', false, false],
  ['1.2.3', true, false],
  ['1.2.3', false, true],
  ['1.2.3', true, true],
] as const)('signs matching desktop checksums for %s (Windows %s, Apple %s)', (version, windowsSigned, apple) => {
  const f = fixture(version)
  try {
    const result = f.run(windowsSigned, apple)
    expect(result.status, result.stderr).toBe(0)
    const envelope = JSON.parse(readFileSync(join(f.dir, 'update-manifest.json'), 'utf8'))
    const expected = [...base, ...(windowsSigned ? [setup, 'latest.yml'] : []), ...(apple && !version.includes('-beta.') ? ['latest-mac.yml'] : [])]
    expect(JSON.parse(envelope.payload).assets).toHaveLength(expected.length)
    const sums = readFileSync(join(f.dir, 'SHA256SUMS.txt'), 'utf8').trim().split('\n')
    expect(sums).toHaveLength(expected.length)
    for (const name of expected) {
      const bytes = readFileSync(join(f.dir, name))
      const sha256 = createHash('sha256').update(bytes).digest('hex')
      expect(readReleaseManifest(envelope, name, f.publicKey)).toEqual({ version, sha256, size: bytes.length })
      expect(sums).toContain(sha256 + '  ' + name)
    }
  } finally { f.remove() }
})

it('refuses incomplete packages, mismatched AppImage metadata and a mismatched signed Windows alias', () => {
  const f = fixture('1.2.3')
  try {
    f.write(linux, 'changed')
    expect(f.run().stderr).toContain('Linux update feed does not match')
    f.write(linux, linux)
    f.write(mac, '')
    expect(f.run().stderr).toContain('empty release asset')
    f.write(mac, mac)
    f.write(setup, 'different file')
    expect(f.run(true).stderr).toContain('Windows installer and update feed do not match')
    rmSync(join(f.dir, windows))
    expect(f.run().status).not.toBe(0)
  } finally { f.remove() }
})
