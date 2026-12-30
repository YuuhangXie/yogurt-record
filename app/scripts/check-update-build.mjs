import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import asar from '@electron/asar'

const [, , file, published, native] = process.argv
const pkg = JSON.parse(asar.extractFile(file, 'package.json'))
assert.equal(pkg.yogurtPreview === true, published === 'false', 'Temporary builds must be marked as previews')
assert.equal(pkg.yogurtPublishedRelease === true, published === 'true', 'Tagged releases must enable channel checks')
assert.equal(pkg.yogurtNativeUpdate === true, native === 'true', 'Native updater metadata must match the selected platform and signing mode')
assert.notEqual(pkg.yogurtPrivateRelease, true, 'Release builds use a public repository')
if (native === 'true') assert.ok(existsSync(join(dirname(file), 'app-update.yml')), 'Missing native update feed')
