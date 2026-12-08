import { createHash, createPublicKey } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cp, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const version = '2.10.1'
const digest = '1a856d2a9edb8e628de88121d7be04cf0e2167f8641650b78fca00b14244cf27'
const cache = join(root, 'out-sparkle', version)

export async function sparkleSDK() {
  await mkdir(dirname(cache), { recursive: true })
  const framework = join(cache, 'Sparkle.framework')
  if (await realpath(join(framework, 'Sparkle')).catch(() => undefined)) return cache
  const work = await mkdtemp(join(dirname(cache), 'download-'))
  try {
    const name = `Sparkle-${version}.tar.xz`
    const archive = join(work, name)
    execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
      '--retry', '3', '--max-time', '180', '--output', archive,
      `https://github.com/sparkle-project/Sparkle/releases/download/${version}/${name}`], { stdio: 'inherit' })
    if (createHash('sha256').update(await readFile(archive)).digest('hex') !== digest) throw new Error('Unexpected Sparkle SDK checksum')
    const unpacked = join(work, 'sdk')
    await mkdir(unpacked)
    execFileSync('tar', ['-xf', archive, '-C', unpacked, 'Sparkle.framework', 'bin/sign_update', 'LICENSE'])
    try { await rename(unpacked, cache) }
    catch (error) { if (error.code !== 'ENOTEMPTY') throw error }
    return cache
  } finally { await rm(work, { recursive: true, force: true }) }
}

export async function stageSparkle(bundle, buildNumber) {
  if (!/^[1-9]\d*$/.test(buildNumber)) throw new Error('Sparkle requires an increasing macOS build number')
  const sdk = await sparkleSDK()
  const contents = join(bundle, 'Contents')
  const frameworkDir = join(contents, 'Frameworks')
  await cp(join(sdk, 'Sparkle.framework'), join(frameworkDir, 'Sparkle.framework'), { recursive: true, verbatimSymlinks: true })
  const licenses = join(contents, 'Resources', 'licenses')
  await mkdir(licenses, { recursive: true })
  await copyFile(join(sdk, 'LICENSE'), join(licenses, 'Sparkle.txt'))

  const headers = join(dirname(await realpath(process.execPath)), '..', 'include', 'node')
  execFileSync('xcrun', ['clang', '-bundle', '-undefined', 'dynamic_lookup', '-fobjc-arc', '-arch', 'arm64',
    '-mmacosx-version-min=14.4', '-I', headers, '-F', sdk, '-framework', 'Cocoa', '-framework', 'Sparkle',
    '-Wl,-rpath,@loader_path', join(root, 'native/yogurt-updater/sparkle.m'),
    '-o', join(frameworkDir, 'yogurt-sparkle.node')], { stdio: 'inherit' })

  const { publicKey } = JSON.parse(await readFile(join(root, 'src/main/release-public-key.json'), 'utf8'))
  const raw = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' }).export({ format: 'jwk' }).x
  const plist = join(contents, 'Info.plist')
  const values = {
    CFBundleVersion: buildNumber,
    SUPublicEDKey: Buffer.from(raw, 'base64url').toString('base64'),
    SUEnableAutomaticChecks: false,
    SUAutomaticallyUpdate: false,
    SURequireSignedFeed: true,
    SUVerifyUpdateBeforeExtraction: true,
  }
  for (const [key, value] of Object.entries(values)) {
    execFileSync('plutil', ['-replace', key, typeof value === 'boolean' ? '-bool' : '-string', String(value), plist])
  }
}
