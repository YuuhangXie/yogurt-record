// Offline validation for inline Markdown links, images and ATX heading fragments.
// Use the Git index for the case-sensitive inventory, even on Windows and macOS.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { posix as path } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const files = new Set(execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean))
const targets = new Set(files)
for (const file of files) {
  for (let dir = path.dirname(file); !targets.has(dir); dir = path.dirname(dir)) targets.add(dir)
}

const headings = new Map()
const links = []
for (const file of files) {
  if (!file.endsWith('.md')) continue
  const ids = new Set()
  headings.set(file, ids)
  let fence
  const lines = readFileSync(path.join(root, file), 'utf8').split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (marker.startsWith(fence)) fence = undefined
      continue
    }
    if (fence) continue
    const heading = line.match(/^#{1,6}\s+(.+)/)?.[1]
    if (heading) {
      const slug = heading.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim().toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').replaceAll(' ', '-')
      let id = slug
      for (let n = 1; ids.has(id); n++) id = slug + '-' + n
      ids.add(id)
    }
    const prose = line.replace(/`[^`]*`/g, '')
    for (const [, url] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (!/^(?:https?:|mailto:)/i.test(url)) links.push({ file, line: index + 1, url })
    }
  }
}

let failures = 0
for (const { file, line, url } of links) {
  const [relative, fragment] = url.split('#')
  const resolved = relative ? path.join(path.dirname(file), decodeURIComponent(relative)) : file
  const target = resolved.replace(/\/$/, '') || '.'
  if (!targets.has(target) || (fragment && !headings.get(target)?.has(decodeURIComponent(fragment)))) {
    console.error(file + ':' + line + ' — missing target ' + url)
    failures++
  }
}
console.log('Checked ' + links.length + ' local links and images in ' + headings.size + ' Markdown files. Failures: ' + failures)
if (failures) process.exitCode = 1
