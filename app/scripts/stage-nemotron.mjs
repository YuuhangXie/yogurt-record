import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const version = '0.3.1'
const release = {
  'darwin-arm64': ['macos-aarch64-cpu.tar.gz', 'd829fedaf29a397c7ce2ff86761c465323efdeab1c61851e2b249cf8e8f85122'],
  'win32-x64': ['windows-x86_64-cpu.zip', '18b422adc6866fcc0778c6505a5ea0bd5d4e10e4916cde6b8687b63ac25ae3c8'],
}[`${process.platform}-${process.arch}`]

export async function stageNemotron(bin = fileURLToPath(new URL('../resources/bin/', import.meta.url))) {
  if (!release) return
  const [suffix, expected] = release
  const archive = `nemo-speech-${version}-${suffix}`
  const name = process.platform === 'win32' ? 'nemo-speech.exe' : 'nemo-speech'
  const target = join(bin, 'nemotron')
  const marker = join(target, '.release')
  if (existsSync(join(target, 'bin', name)) && existsSync(marker) && readFileSync(marker, 'utf8') === expected) return
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-nemotron-'))
  try {
    const response = await fetch(`https://github.com/NVIDIA/NeMo-Speech.cpp/releases/download/v${version}/${archive}`, { signal: AbortSignal.timeout(90_000) })
    if (!response.ok) throw new Error(`Nemotron download failed (${response.status})`)
    const data = Buffer.from(await response.arrayBuffer())
    if (createHash('sha256').update(data).digest('hex') !== expected) throw new Error('Nemotron archive checksum mismatch')
    const archivePath = join(dir, archive)
    writeFileSync(archivePath, data)
    // Windows Git installations can put GNU tar ahead of the system tar, and GNU tar cannot extract ZIP archives.
    const result = process.platform === 'win32'
      ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
          'Expand-Archive -LiteralPath $env:YOGURT_NEMOTRON_ARCHIVE -DestinationPath $env:YOGURT_NEMOTRON_TARGET -ErrorAction Stop'],
        { stdio: 'inherit', env: { ...process.env, YOGURT_NEMOTRON_ARCHIVE: archivePath, YOGURT_NEMOTRON_TARGET: dir } })
      : spawnSync('tar', ['-xf', archivePath, '-C', dir], { stdio: 'inherit' })
    if (result.status !== 0) throw result.error ?? new Error('Could not extract the Nemotron release')
    const source = join(dir, archive.replace(/\.(?:zip|tar\.gz)$/, ''))
    if (!existsSync(join(source, 'bin', name))) throw new Error('Missing Nemotron executable in release archive')
    mkdirSync(dirname(target), { recursive: true })
    rmSync(target, { recursive: true, force: true })
    for (const folder of ['bin', 'lib', 'share']) {
      if (existsSync(join(source, folder))) cpSync(join(source, folder), join(target, folder), { recursive: true, verbatimSymlinks: true })
    }
    for (const file of ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md']) if (existsSync(join(source, file))) cpSync(join(source, file), join(target, file))
    writeFileSync(marker, expected)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
