const { Worker } = require('node:worker_threads')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

const root = path.resolve(__dirname, '..')
const output = path.join(root, '.test-live')
fs.rmSync(output, { recursive: true, force: true })

const compile = spawnSync('tsc', [
  '--target', 'ES2022',
  '--module', 'commonjs',
  '--moduleResolution', 'node',
  '--lib', 'ES2022,DOM',
  '--strict',
  '--skipLibCheck',
  '--outDir', output,
  path.join(root, 'src/live/liveTypes.ts'),
  path.join(root, 'src/live/sharedLayout.ts'),
  path.join(root, 'src/live/workerCore.ts'),
], { cwd: root, stdio: 'inherit' })

if (compile.error) throw compile.error
assert.equal(compile.status, 0, 'Live worker core TypeScript compilation failed')
fs.writeFileSync(path.join(output, 'package.json'), JSON.stringify({ type: 'commonjs' }))

const { CONTROL, createLiveSharedBuffer, initialiseLiveBuffer, readLiveSnapshot } = require(path.join(output, 'sharedLayout.js'))
const corePath = path.join(output, 'workerCore.js')

const workerSource = `
  const { parentPort, workerData } = require('node:worker_threads')
  const { runLiveWorker } = require(workerData.corePath)
  runLiveWorker(workerData.shared, workerData.config, (message) => parentPort.postMessage(message))
`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function runScenario(mode, durationMs, options = {}) {
  const capacity = options.capacity ?? 8
  const producers = mode === 'peterson' ? 1 : (options.producers ?? 2)
  const consumers = mode === 'peterson' ? 1 : (options.consumers ?? 2)
  const shared = createLiveSharedBuffer(capacity)
  initialiseLiveBuffer(shared, capacity)
  const configs = [
    ...Array.from({ length: producers }, (_, workerId) => ({
      mode, workerId, role: 'producer', name: 'P' + workerId, capacity,
      workDelayMs: options.workDelayMs ?? 3, raceWindowMs: options.raceWindowMs ?? 16,
    })),
    ...Array.from({ length: consumers }, (_, index) => ({
      mode, workerId: producers + index, role: 'consumer', name: 'C' + index, capacity,
      workDelayMs: options.workDelayMs ?? 3, raceWindowMs: options.raceWindowMs ?? 16,
    })),
  ]

  const workers = configs.map((config) => new Worker(workerSource, {
    eval: true,
    workerData: { corePath, shared, config },
  }))
  let errors = []
  for (const worker of workers) {
    worker.on('message', (message) => {
      if (message.type === 'error') errors.push(message.message)
    })
  }

  Atomics.store(new Int32Array(shared), CONTROL.RUNNING, 1)
  Atomics.notify(new Int32Array(shared), CONTROL.RUNNING)
  await sleep(durationMs)
  const control = new Int32Array(shared)
  Atomics.store(control, CONTROL.STOP, 1)
  Atomics.store(control, CONTROL.RUNNING, 1)
  for (const index of [
    CONTROL.RUNNING, CONTROL.TAS_LOCK, CONTROL.SEM_MUTEX, CONTROL.EMPTY, CONTROL.FULL,
    CONTROL.NOT_FULL_SEQUENCE, CONTROL.NOT_EMPTY_SEQUENCE,
  ]) Atomics.notify(control, index)

  await Promise.all(workers.map((worker) => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(mode + ' workers did not stop')), 3000)
    worker.once('exit', (code) => { clearTimeout(timeout); code === 0 ? resolve() : reject(new Error('Worker exited with code ' + code)) })
    worker.once('error', reject)
  })))

  const snapshot = readLiveSnapshot(shared, capacity)
  assert.equal(snapshot.activeWorkers, 0, mode + ' leaked active workers')
  assert.equal(errors.length, 0, mode + ' worker errors: ' + errors.join('; '))
  return snapshot
}

async function main() {
  for (const mode of ['tas', 'peterson', 'semaphore', 'monitor']) {
    const snapshot = await runScenario(mode, 700, { workDelayMs: 3 })
    assert.ok(snapshot.produced > 0, mode + ' produced no items')
    assert.ok(snapshot.consumed > 0, mode + ' consumed no items')
    assert.equal(snapshot.criticalViolations, 0, mode + ' violated mutual exclusion')
    assert.equal(snapshot.overflow, 0, mode + ' overflowed the buffer')
    assert.equal(snapshot.underflow, 0, mode + ' underflowed the buffer')
    assert.equal(snapshot.lost, 0, mode + ' lost items')
    assert.equal(snapshot.corrupt, 0, mode + ' corrupted payloads')
    assert.equal(snapshot.duplicates, 0, mode + ' consumed duplicate items')
    assert.ok(snapshot.occupancy >= 0 && snapshot.occupancy <= snapshot.capacity, mode + ' broke buffer bounds')
    assert.equal(snapshot.occupiedSlots, snapshot.occupancy, mode + ' slot count diverged from occupancy')
    assert.equal(snapshot.produced - snapshot.consumed, snapshot.occupancy, mode + ' ledger did not balance')
    console.log(mode + ': protected worker test passed')
  }

  const unsafe = await runScenario('none', 800, {
    capacity: 4, producers: 3, consumers: 3, workDelayMs: 0, raceWindowMs: 18,
  })
  const demonstratedRace =
    unsafe.criticalViolations > 0 || unsafe.lost > 0 || unsafe.corrupt > 0 ||
    unsafe.overflow > 0 || unsafe.underflow > 0 || unsafe.duplicates > 0 ||
    unsafe.occupancy < 0 || unsafe.occupancy > unsafe.capacity ||
    unsafe.occupiedSlots !== unsafe.occupancy
  assert.ok(demonstratedRace, 'Unprotected worker stress run did not expose a race-related invariant failure')
  console.log('none: unprotected race was observed')
  console.log('Live worker tests passed.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
}).finally(() => {
  fs.rmSync(output, { recursive: true, force: true })
})
