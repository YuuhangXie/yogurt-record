import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { stageSparkle } from './sparkle-pack.mjs'

function checkBridge(bundle) {
  const bridge = createRequire(import.meta.url)(join(bundle, 'Contents', 'Frameworks', 'yogurt-sparkle.node'))
  for (const method of ['start', 'cancel', 'install']) assert.equal(typeof bridge[method], 'function')
}

if (process.argv[2]) {
  checkBridge(resolve(process.argv[2]))
} else {
  const work = await mkdtemp(join(tmpdir(), 'yogurt-sparkle-'))
  try {
    const contents = join(work, 'Contents')
    await mkdir(join(contents, 'Frameworks'), { recursive: true })
    await writeFile(join(contents, 'Info.plist'), '<plist version="1.0"><dict/></plist>')
    await stageSparkle(work, '1')
    checkBridge(work)
  } finally { await rm(work, { recursive: true, force: true }) }
}
