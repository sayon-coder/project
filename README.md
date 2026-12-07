# SYNC — Process Synchronization Simulator

A deterministic, replayable laboratory for the classic **producer–consumer / bounded-buffer**
problem. It demonstrates the critical-section problem and five ways to solve it — from an
unprotected race condition up to semaphores and monitors — with every step visible, auditable,
and reproducible.

The same seed always produces the same run, so when you switch protection modes the
**synchronization strategy is the only thing that changes**. That is what makes the comparison fair.

> Built as an Operating Systems practical. Runs fully offline, no CDN fonts or external assets.

---

## Table of contents

- [What it demonstrates](#what-it-demonstrates)
- [Quick start](#quick-start)
- [Guided demo](#guided-demo)
- [Protection modes](#protection-modes)
- [The screen](#the-screen)
- [Verifier invariants](#verifier-invariants)
- [Controls](#controls)
- [How the simulation works](#how-the-simulation-works)
- [Project structure](#project-structure)
- [Design notes](#design-notes)
- [Demo script](#demo-script)
- [Validation](#validation)
- [Tech stack](#tech-stack)
- [Limitations](#limitations)

---

## What it demonstrates

- **The race condition.** Multiple processes read and write a shared buffer with no coordination.
  Items get overwritten, consumers read half-written slots, and the ledger stops balancing.
- **The critical section.** Each process executes a fixed sequence of instructions; the dangerous
  ones touch shared state. Mutual exclusion means at most one process is inside that section.
- **Busy waiting vs. blocking.** Test-and-Set and Peterson's spin and burn CPU. Semaphores and
  monitors put waiting processes to sleep in queues.
- **Correctness you can check.** A live verifier evaluates five invariants on every tick, so the
  fix is demonstrated by the system itself rather than asserted.

The app does **not** create real OS threads. A browser has one thread; concurrency is modelled
instruction-by-instruction on a virtual clock. This is the correct way to visualise and replay
concurrent behaviour.

---

## Quick start

**Requirements:** Node.js 20.19+ (or 22.12+), npm.

```bash
npm install
npm run dev
```

Open the printed URL (usually <http://localhost:5173/>). Best viewed at **1366×768** or
**1280×720**.

Static production build:

```bash
npm run build      # type-check + bundle into dist/
npm run preview    # serve the built bundle locally
```

The build is a single self-contained page in `dist/` (≈81 KB gzipped) and can be opened or
served without a network connection.

---

## Guided demo

The app opens with a **guided tour** already running, designed for someone who has never seen
the topic:

1. **It drives the simulator for you.** Each step changes the mode, resets, plays, and pauses at
   the right moment — you only press **Next** (or let **auto** advance).
2. **A narrator explains the current tick** in plain language: who is inside the critical section,
   who is asleep, who is spinning, and why.
3. **Every panel has a one-line caption** explaining what it is, and the Verifier shows a plain
   meaning under each check.
4. **Simple view** (default) hides the event log and lock detail to keep the screen calm.
   **Expert view** restores the full log, semaphore counters, flags, `turn`, and wait queues.

The tour covers: the shared buffer → the unprotected race → the red verifier → the same run on a
semaphore → all checks green → how to compare the other modes.

---

## Protection modes

Switch with the tabs or the number keys. All modes run on the same seed and workload.

| Key | Mode | Mechanism | Concept demonstrated | Trade-off |
| --- | --- | --- | --- | --- |
| `1` | **Unprotected** | No gates at all | Race condition, lost updates | Incorrect by design — this is the bug |
| `2` | **Test-and-Set** | Atomic `testAndSet` on one boolean lock | Spinlock, mutual exclusion | Losers spin, wasting CPU |
| `3` | **Peterson's** | `flag[]` + `turn`, software-only | Classic two-process mutual exclusion | Only correct for 2 processes; counts locked to 1/1 |
| `4` | **Semaphore** | Counting `empty`/`full` + binary `mutex` | Counting semaphores, blocking | Waiters sleep in FIFO queues |
| `5` | **Monitor** | Owner + entry queue + condition variables | Monitor with `wait`/`signal` | Higher-level; hides the lock |

Peterson's mode automatically fixes the producer and consumer counts at **1 / 1** and explains
why, because the algorithm is only correct for two processes.

---

## The screen

The layout is a three-column instrument panel: **setup → machine → log**.

Above it, a **guided-tour strip** explains the current step and can drive the demo. At the top of
the centre column, a **narrator** states in one sentence what is happening at this tick. In
**Simple** view the right-hand log and the lock detail are hidden; **Expert** restores them.

### Left rail — Scenario

The experiment's controls and scoreboard.

| Control | Meaning |
| --- | --- |
| **Buffer slots** | Capacity of the shared buffer |
| **Producers / Consumers** | Number of each process (locked to 1/1 in Peterson's) |
| **Seed** | Randomness fingerprint — same seed, same run |
| **New** | Roll a fresh seed |
| **Protection** | Active mode, plain-language description, and caveat |

**Run metrics** (cumulative over the timeline):

| Metric | Meaning |
| --- | --- |
| `produced` / `consumed` | Items successfully written / read |
| `lost items` | Items overwritten due to a collision |
| `corrupt reads` | Consumers that read a slot failing its checksum |
| `spin ticks` | CPU burned busy-waiting |
| `wait ticks` / `longest wait` | Time spent blocked, and the worst single wait |

### Centre top — Process lanes

One row per process, showing:

- **PROC** — `P0…`, `C0…`
- **STATE** — `THINK`, `ENTRY`, `SPIN`, `BLOCKED`, `CRITICAL`, `EXIT`
- **ACTIVITY** — the instruction currently executing
- **SPIN / WAIT** — per-process spin and wait counters

### Centre middle — Shared buffer

The buffer itself. Every slot shows its value and owning producer; a freshly written slot is
highlighted. An integrity badge reads **CONSISTENT** or **compromised**, and the occupancy bar
shows `occupancy / capacity`.

### Centre — Synchronization state

Mode-specific instrumentation: lock ownership, semaphore counters, Peterson flags and `turn`,
monitor owner, and the wait queues for each blocked need.

### Centre bottom — Verifier

Five invariants evaluated against the current frame (see below). Green means the system is
correct at this tick; red means the race has caused damage.

### Right rail — Event trace

Every state change, timestamped by tick, newest at the bottom. Filter by process. The panel keeps
the most recent 200 events up to the current tick, so scrubbing stays responsive.

### Bottom — Transport

Timeline scrubber across all 3,601 frames, current tick, and speed presets (2×, 6×, 12×, 30×).

---

## Verifier invariants

| Check | What it asserts | A failure looks like |
| --- | --- | --- |
| **Mutual exclusion** | At most one process in `CRITICAL` | `2 inside` / `3 inside` |
| **Buffer bounds** | `0 ≤ occupancy ≤ capacity` | `9 / 8` |
| **Payload integrity** | No consumer read a slot with a bad checksum | `19 bad reads` |
| **Ledger balance** | `produced − consumed = occupancy` | `79 − 51 = 28` |
| **Lost items** | No item was overwritten | `32 overwritten` |

In Unprotected mode these turn red within seconds. In every protected mode they stay green for
the entire run.

---

## Controls

| Input | Action |
| --- | --- |
| `Space` | Run / pause |
| `→` | Step one tick forward |
| `←` | Step one tick back |
| `R` | Reset to tick 0 |
| `1`–`5` | Switch protection mode |
| Scrubber | Jump anywhere in the recorded timeline |
| Speed buttons | 2×, 6×, 12×, 30× ticks per second |
| **Next / Back** | Move through the guided tour |
| **auto** | Let the tour advance itself (manual controls pause it) |
| **Simple / Expert** | Switch between the calm view and the full instrument panel |
| **Hide / Start tour** | Close the tour strip, or bring it back |

Keyboard shortcuts are ignored while typing in an input or select. Any manual control press pauses
the auto-tour so it never overrides what you are doing.

---

## How the simulation works

```
config + seed
      │
      ▼
 simulate()  ──►  Timeline { frames[0…3600], events[] }
      │
      ▼
 App holds the current frame index (play/pause/step/scrub)
      │
      ▼
 Lanes · BufferView · SyncState · Verifier · TracePanel
```

1. **Deterministic PRNG.** `mulberry32(seed)` drives think times and the per-tick process ordering.
   This is the only source of randomness, so a seed fully determines a run.
2. **Tick loop.** Every tick, ready processes are shuffled and each advances one machine
   instruction.
3. **Process lifecycle.** `THINK → ENTRY/SPIN/BLOCKED → CRITICAL → EXIT → THINK`.
4. **Micro-instructions make races visible.**
   - Producer: `read tail → stage item → write slot → commit tail → publish`
   - Consumer: `read head → load slot → verify checksum → clear slot → commit head → account`
   Two producers can read the same `tail` before either commits, which produces the overwrite and
     lost-item behaviour in Unprotected mode.
5. **Integrity tracking.** Each item carries a checksum; consumers verify it, which exposes
   corrupt reads.
6. **Snapshots.** After each tick the engine stores a frame: process views, slots, occupancy,
   synchronization gauges, metrics, and the newest freshly-written slot.
7. **Replay.** The full timeline is computed once and memoised. Playback, stepping and scrubbing
   only change which precomputed frame is displayed — no re-simulation, so reverse scrubbing is
   instantaneous and exact.

The engine is pure TypeScript with **no React dependency**. The UI only renders `Frame` objects.

---

## Project structure

```
os practical/
├─ index.html               # entry document (offline favicon + theme colour)
├─ package.json
├─ tsconfig.json
├─ vite.config.ts           # base: './' so dist/ works from any path
├─ README.md
└─ src/
   ├─ main.tsx              # React root
   ├─ App.tsx               # state, playback RAF loop, keyboard, layout
   ├─ engine/               # pure TypeScript, no UI imports
   │  ├─ prng.ts            # seeded mulberry32 + shuffle
   │  ├─ types.ts           # shared engine/UI types
   │  ├─ strategies.ts      # five synchronization strategies + metadata
   │  └─ simulator.ts       # timeline generation, tick loop, metrics
   ├─ styles/
   │  ├─ tokens.css         # light palette, type scale, base reset
   │  └─ app.css            # layout and components
   └─ ui/
      ├─ TopBar.tsx         # brand, mode tabs, clock, run/step/reset
      ├─ Guide.tsx          # guided-tour strip and Simple/Expert switch
      ├─ guideSteps.ts      # tour script: text + actions + dwell time
      ├─ Narrator.tsx       # plain-language "what is happening" panel
      ├─ ScenarioPanel.tsx  # config steppers, seed, strategy notes, metrics
      ├─ Lanes.tsx          # per-process rows
      ├─ BufferView.tsx     # buffer slots, integrity, occupancy
      ├─ SyncState.tsx      # mode-specific gauges and queues
      ├─ Verifier.tsx       # five live invariants
      ├─ TracePanel.tsx     # filterable, windowed event log
      ├─ TransportBar.tsx   # scrubber and speed presets
      └─ SectionHead.tsx    # shared section header + caption
```

---

## Design notes

- **Light, hairline instrument panel.** Warm off-white background, white panels, single grey
  border weight, one amber signal colour. No gradients, shadows, glassmorphism or external fonts.
- **Status is semantic, not decorative.** Green = healthy, red = fault, amber = active/signal,
  blue = waiting. The trace log is limited to three semantic colours.
- **Motion carries meaning.** The run button pulses when idle at tick 0, critical-section chips
  pulse, blocked chips breathe, a fresh slot pops, and the tour shows a progress line. All motion
  is disabled under `prefers-reduced-motion`.
- **Plain language on top, engineering underneath.** The narrator and panel captions explain what
  is happening; Simple view hides the dense log and lock detail; Expert view exposes everything.
- **System fonts only.** `system-ui`, `Segoe UI`, `Cascadia Mono`/`Consolas` fallbacks — nothing is
  downloaded, so it works offline.
- **Fits a laptop.** Layout is tuned for 1366×768 and 1280×720 without page scrolling.
- **Reduced motion by default.** All animation is state-driven; there are no gratuitous transitions.

---

## Demo script

**Fastest path (guided):** open the app and press **Next** through the tour. It runs the race,
jumps to a broken tick, switches to a semaphore, and lands on an all-green verifier — no setup.

**Manual path (for questions):**

1. Open on **Unprotected** with seed **47**. Press **Run**. Within seconds the verifier turns red
   (`2–3 inside`, `24 / 8`, corrupt reads) and lost items accumulate. This is the race condition.
2. Press **Reset**, switch to **Semaphore** (`4`) with the same seed. Run: every invariant stays
   green, and consumers visibly sit in `BLOCKED` queues instead of spinning.
3. Switch to **Test-and-Set** (`2`): correctness again, but `spin ticks` climb — the cost of busy
   waiting.
4. Switch to **Peterson's** (`3`): watch `flag[]` and `turn` decide who enters; counts lock to 1/1.
5. Switch to **Monitor** (`5`): show the owner, entry queue, and condition queues.
6. Drag the scrubber backwards to replay any exact moment.
7. Toggle **Expert** to show the full event log and lock state.

The argument to make out loud: modes 2 and 3 are correct but waste CPU; modes 4 and 5 are correct
and block instead of spin. The verifier is what proves correctness is real, not cosmetic.

---

## Validation

- `npm run build` passes TypeScript strict mode and produces a clean bundle.
- A headless seed sweep over all protected modes, multiple buffer sizes and producer/consumer
  shapes reports **0 lost items, 0 corrupt reads and a balanced ledger** for every run.
- The Unprotected run reliably produces the expected damage (hundreds of lost items and corrupt
  reads by tick 3600), confirming the demonstration is not a cosmetic effect.
- Browser checks at 1366×768 show all panels fit without page scroll and no console errors.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 19 + TypeScript |
| Build | Vite 7 |
| Engine | Pure TypeScript (no framework) |
| Styling | Plain CSS with design tokens |
| Runtime | Browser, fully offline |

---

## Limitations

- **Simulated concurrency, not real threads.** Processes are state machines on a virtual clock.
  This is intentional and makes runs deterministic and replayable.
- **Peterson's is two-process only.** The UI enforces 1 producer / 1 consumer.
- **Monitor is simplified.** FIFO wakeups and a single entry queue — enough to demonstrate
  condition variables, not a production kernel.
- **Integrity is checksum + ledger based**, not real memory protection.
- **All processes make progress when protected**; fairness/liveness is not formally proven, only
  observed across the seed sweep.

---

*Educational project — Operating Systems practical.*
