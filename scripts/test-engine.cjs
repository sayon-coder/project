const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

const root = path.resolve(__dirname, '..')
const output = path.join(root, '.test-engine')
fs.rmSync(output, { recursive: true, force: true })

const compile = spawnSync('tsc', [
  '--target', 'ES2022',
  '--module', 'commonjs',
  '--moduleResolution', 'node',
  '--strict',
  '--skipLibCheck',
  '--outDir', output,
  path.join(root, 'src/engine/types.ts'),
  path.join(root, 'src/engine/prng.ts'),
  path.join(root, 'src/engine/strategies.ts'),
  path.join(root, 'src/engine/simulator.ts'),
], { cwd: root, stdio: 'inherit' })

if (compile.error) throw compile.error
assert.equal(compile.status, 0, 'Engine TypeScript compilation failed')
fs.writeFileSync(path.join(output, 'package.json'), '{"type":"commonjs"}\n')
const { simulate } = require(path.join(output, 'simulator.js'))

const protectedModes = ['tas', 'peterson', 'semaphore', 'monitor']
const seeds = [1, 7, 47, 99, 2026]
const scenarios = [
  { bufferSize: 4, producers: 1, consumers: 1 },
  { bufferSize: 8, producers: 2, consumers: 2 },
  { bufferSize: 12, producers: 3, consumers: 3 },
]
let checkedFrames = 0

for (const mode of protectedModes) {
  for (const seed of seeds) {
    for (const scenario of scenarios) {
      const timeline = simulate({ mode, seed, ticks: 1200, ...scenario })
      for (const frame of timeline.frames) {
        const activeCritical = frame.procs.filter((proc) => proc.state === 'CRITICAL').length
        assert.ok(activeCritical <= 1, `${mode} allowed ${activeCritical} critical processes at tick ${frame.t}`)
        assert.ok(frame.occupancy >= 0 && frame.occupancy <= frame.capacity, `${mode} exceeded buffer bounds at tick ${frame.t}`)
        assert.equal(frame.metrics.lost, 0, `${mode} lost an item at tick ${frame.t}`)
        assert.equal(frame.metrics.corrupt, 0, `${mode} produced an invalid read at tick ${frame.t}`)
        assert.equal(frame.metrics.produced - frame.metrics.consumed, frame.occupancy, `${mode} ledger mismatch at tick ${frame.t}`)
        checkedFrames += 1
      }
    }
  }
}

const raceConfig = { mode: 'none', seed: 47, ticks: 1200, bufferSize: 8, producers: 2, consumers: 2 }
const race = simulate(raceConfig)
const raceEnd = race.frames[race.frames.length - 1]
const maxCritical = Math.max(...race.frames.map((frame) => frame.procs.filter((proc) => proc.state === 'CRITICAL').length))
assert.ok(raceEnd.metrics.lost > 0, 'Unprotected mode did not demonstrate lost items')
assert.ok(raceEnd.metrics.corrupt > 0, 'Unprotected mode did not demonstrate invalid reads')
assert.ok(maxCritical > 1, 'Unprotected mode did not demonstrate overlapping critical sections')

const first = simulate({ mode: 'semaphore', seed: 47, ticks: 500, bufferSize: 8, producers: 2, consumers: 2 })
const second = simulate({ mode: 'semaphore', seed: 47, ticks: 500, bufferSize: 8, producers: 2, consumers: 2 })
assert.deepEqual(first.frames, second.frames, 'Same seed and configuration must produce identical frames')
assert.deepEqual(first.events, second.events, 'Same seed and configuration must produce identical event traces')

fs.rmSync(output, { recursive: true, force: true })
console.log(`Engine checks passed: ${checkedFrames.toLocaleString()} protected frames, unprotected race reproduction, and deterministic replay.`)
