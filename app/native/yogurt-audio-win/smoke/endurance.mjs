// A real-time long call on VB-CABLE. Only a generated test tone is used.
// Drain PCM continuously. Holding all helper output would take hundreds of MB.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

const exe = process.argv[2], dir = mkdtempSync(join(tmpdir(), 'record-soak-'))
const minute = 60000, duration = 90 * minute + 15000
const tone = join(dir, 'test.wav')
execFileSync(process.execPath, ['smoke/smoke.mjs', exe, 'tone', tone])
const play = spawn('powershell', ['-NoProfile', '-Command',
  "$p = New-Object Media.SoundPlayer '" + tone.replaceAll("'", "''") + "'; $p.PlayLooping(); Start-Sleep 6000"])
try {
  await delay(2000)
  const rec = spawn(exe, ['record', '--dir', dir], { stdio: ['pipe', 'pipe', 'inherit'] })
  const start = performance.now()
  let previous = start, maxGap = 0, total = 0
  rec.stdout.on('data', data => {
    const now = performance.now()
    total += data.length
    maxGap = Math.max(maxGap, now - previous)
    previous = now
  })
  const timers = [[20 * minute, 'pause'], [20 * minute + 10000, 'resume'], [45 * minute, 'mute 1'],
    [46 * minute, 'unmute 2'], [duration, 'stop']].map(([ms, command]) => setTimeout(() => {
    console.log('Elapsed ms', Math.round(performance.now() - start), command)
    rec.stdin.write(command + '\n')
  }, ms))
  const report = setInterval(() => console.log('Minutes', Math.round((performance.now() - start) / minute), 'bytes', total, 'max gap ms', maxGap), 5 * minute)
  const killer = setTimeout(() => rec.kill(), duration + 30000)
  const [code] = await once(rec, 'close')
  for (const t of [...timers, report, killer]) clearTimeout(t)
  assert.equal(code, 0)
  assert.ok(total > 500000000 && maxGap < 16000, 'live output stopped')
  const info = JSON.parse(execFileSync(exe, ['inspect', '--dir', dir], { encoding: 'utf8', timeout: 120000 }))
  console.log('Saved', JSON.stringify(info))
  // File timestamps follow the meeting clock. A pause must leave silence on
  // both tracks, otherwise everything after it would move relative to the video.
  assert.ok(Math.abs(info.durationMs - duration) < 3000, 'recording duration differs from meeting time')
  assert.ok(Math.abs(info.tracks.me.durationMs - info.tracks.them.durationMs) < 50, 'track ends diverged')
  for (const side of ['me', 'them']) {
    const file = join(dir, side + '.ogg')
    const decoder = spawn(exe, ['decode', file], { stdio: ['ignore', 'pipe', 'inherit'] })
    const exit = once(decoder, 'close')
    let samples = 0, tail = Buffer.alloc(0)
    const activity = new Uint32Array(91)
    let pausedPeak = 0, mutedPeak = 0
    for await (const block of decoder.stdout) {
      const data = tail.length ? Buffer.concat([tail, block]) : block
      let i = 0
      for (; i + 4 <= data.length; i += 4, samples++) {
        const amp = Math.abs(data.readFloatLE(i))
        if (!Number.isFinite(amp)) throw new Error(side + ' invalid sample at ' + samples)
        if (amp > 0.02) activity[Math.floor(samples / 960000)]++
        // Exclude command and codec boundaries. Pause at 20:00–20:10, mute at 45:00–46:00.
        if (samples >= 1201 * 16000 && samples < 1209 * 16000) pausedPeak = Math.max(pausedPeak, amp)
        if (samples >= 2701 * 16000 && samples < 2759 * 16000) mutedPeak = Math.max(mutedPeak, amp)
      }
      tail = data.subarray(i)
    }
    assert.equal((await exit)[0], 0)
    assert.equal(tail.length, 0)
    console.log(side, 'bytes', statSync(file).size, 'decoded seconds', samples / 16000, 'pause peak', pausedPeak, 'mute peak', mutedPeak)
    assert.ok(Math.abs(samples / 16 - info.durationMs) < 250)
    assert.ok(pausedPeak < 0.001, side + ' should be silent while paused')
    assert.ok(side === 'me' ? mutedPeak < 0.001 : mutedPeak > 0.02, 'only the microphone should be silent')
    for (let i = 0; i < activity.length; i++) {
      if (side === 'me' && i === 45) continue // this entire minute is muted, checked above
      assert.ok(activity[i] > 16000, side + ' lost signal in minute ' + i)
    }
  }
  console.log('90-minute continuous recording with pause and microphone mute passed')
} finally {
  play.kill()
  rmSync(dir, { recursive: true, force: true })
}
