# SYNC LAB — Process Synchronization Simulator

A guided, visual simulator for the **Producer–Consumer / Bounded Buffer** problem. It is designed for an Operating Systems practical: start with the guided lesson, watch the race condition appear, apply synchronization, and use the live checks to explain why the protected version works.

The first screen is deliberately beginner-friendly. Technical instrumentation is available through **Detailed view** when you are ready to inspect it.

## What you will learn

- What producers, consumers and a shared buffer do.
- Why two processes changing shared data together can cause a race condition.
- What a critical section is and why it needs protection.
- How Test-and-Set, Peterson's algorithm, semaphores and monitors coordinate access.
- Why busy waiting and blocking are different.
- How runtime invariants help identify an incorrect execution.

The simulator does **not** create real operating-system threads. A browser runs the model as deterministic, instruction-by-instruction interleaving on a virtual clock. That makes the execution inspectable, repeatable and reversible.

## Quick start

**Requirements:** Node.js 20.19+ (or 22.12+) and npm.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173/`).

Production build and local preview:

```bash
npm run build
npm run preview
```

The production bundle is self-contained and does not require external fonts, images or runtime APIs.

## First-time walkthrough

The guided lesson opens automatically. Use **Next step** to move through it at your own pace. It does not advance unexpectedly or take control away from you.

1. **Understand the idea:** producers add items; consumers remove them; both use the same buffer.
2. **See the problem:** run without protection and watch the processes overlap.
3. **Understand the fault:** inspect overwritten items, invalid reads and the verifier.
4. **Apply a solution:** switch to a semaphore and watch processes wait safely when they cannot proceed.
5. **Check the result:** inspect the five live correctness checks.
6. **Explore:** select any method and switch to Detailed view for queues, counters and the event trace.

You can close the lesson at any time and restart it from **Start guide**. Manual controls always take priority over the lesson.

## The five methods

| Method | How it works | Main trade-off |
| --- | --- | --- |
| No protection | Processes enter without a lock | Demonstrates race conditions and data loss |
| Test-and-Set | An atomic lock protects the shared area | Waiting processes spin and consume CPU time |
| Peterson's algorithm | Two processes use intent flags and a turn variable | Correct for exactly two processes |
| Semaphore | Counting tokens track free slots and available items; a mutex protects updates | Processes block in queues instead of spinning |
| Monitor | A monitor lock and condition queues coordinate entry | Higher-level abstraction using condition waits and signals |

Peterson's mode intentionally fixes the setup at one producer and one consumer. The algorithm is a two-process mutual-exclusion solution; it is not a general N-process lock.

## Reading the screen

- **Live explanation:** describes what is happening now and what to notice.
- **Process cards:** show what each producer or consumer is doing in plain language.
- **Shared buffer:** each box is one slot; a filled slot contains an item and an empty slot is available.
- **Automatic checks:** verify mutual exclusion, buffer bounds, payload validity, ledger balance and lost items.
- **Run summary:** counts items produced, consumed, lost and read incorrectly.
- **Detailed view:** adds synchronization counters, owner state, waiting queues and a filterable event trace.
- **Timeline:** pause, step or scrub backwards to inspect an exact moment.

## Controls

| Control | Action |
| --- | --- |
| Run / Pause | Start or pause playback |
| Step | Advance one simulation tick |
| Reset | Return to tick zero |
| Timeline slider | Jump to any recorded tick |
| 1–5 | Select one of the five methods |
| Space | Run / pause (when focus is not in a control) |
| Left / Right arrows | Move one tick backward / forward |
| R | Reset |
| Detailed view | Show instrumentation and event trace |

Keyboard shortcuts are ignored while typing in an input, select or editable field. Space retains normal button behaviour when a button is focused.

## Simulation and repeatability

The engine is pure TypeScript and has no React dependency. It produces a timeline of immutable frames and trace events once; playback and scrubbing select stored frames rather than re-running the model.

Randomness is derived from independent deterministic streams for each process and scheduler tick. A process being blocked therefore cannot consume random values and shift another process's scheduling sequence. Given the same seed and configuration, a run is exactly reproducible. Different protection methods still naturally produce different waiting and completion times because they change the execution.

## Correctness checks

The live verifier checks:

1. **Mutual exclusion:** no more than one process is in the critical section.
2. **Buffer bounds:** the occupancy counter remains between zero and capacity.
3. **Payload integrity:** consumers do not accept an empty or checksum-invalid payload.
4. **Ledger balance:** produced minus consumed equals the current occupancy counter.
5. **Lost items:** a producer has not overwritten an unread slot.

The unprotected mode is expected to fail these checks. The four protected methods are tested across multiple seeds and producer/consumer configurations.

## Validation

```bash
npm run build
npm test
```

`npm test` compiles the isolated engine and checks every frame across a seed/configuration sweep. It verifies protected-mode invariants, confirms that the unprotected scenario reproduces a race, and checks that the same seed generates identical frames and trace events. GitHub Actions runs both the production build and engine checks on pushes and pull requests.

## Limitations

- Concurrency is simulated by a single-threaded virtual scheduler, not by real OS threads.
- Peterson's algorithm is restricted to two processes.
- The monitor is an educational model of a monitor lock and condition queues, not a production kernel implementation.
- The payload checksum detects invalid or empty reads; it is not hardware memory protection.
- The simulator demonstrates observed safety and waiting behaviour. It does not formally prove fairness or liveness for every possible scheduler.
