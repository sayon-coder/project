import type { ModeId } from '../engine/types'

export interface GuideAction {
  mode?: ModeId
  reset?: boolean
  play?: boolean
  speed?: number
  /** Position in the timeline as a ratio 0..1. */
  seek?: number
}

export interface GuideStep {
  title: string
  body: string
  note?: string
  action?: GuideAction
  /** Auto-advance after this many milliseconds. Omit to wait for the user. */
  dwell?: number
}

/**
 * The guided demo. Each step can drive the simulator directly, so a first-time
 * user only has to press Next (or let auto-play advance) to see the whole story.
 */
export const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'A shared shelf, four processes',
    body:
      'Producers P0 and P1 put items on a shelf. Consumers C0 and C1 take them off. One buffer, shared by everyone.',
    note: 'Everyone starts in THINK. Press Next and the app will run the demo for you.',
    action: { mode: 'none', reset: true, play: false },
  },
  {
    title: 'Run it with no protection',
    body:
      'The simulation is starting. Watch the four process lanes and the Verifier underneath them.',
    note: 'Green means the system is correct. Red means something broke.',
    action: { mode: 'none', reset: true, play: true, speed: 6 },
    dwell: 6500,
  },
  {
    title: 'That red panel is the race condition',
    body:
      'Two producers wrote the same slot. Items were lost and consumers read bad data — because nothing stopped them entering the buffer together.',
    note: 'Look at the Verifier: mutual exclusion, buffer bounds, integrity, ledger, lost items.',
    action: { mode: 'none', play: false, seek: 0.28 },
  },
  {
    title: 'The same run, now protected',
    body:
      'Switching to a semaphore: one binary lock lets a single process in, and two counters track free slots and available items.',
    note: 'Same seed, same workload — only the rule changes. That is the fair comparison.',
    action: { mode: 'semaphore', reset: true, play: true, speed: 12 },
    dwell: 7000,
  },
  {
    title: 'All five checks stay green',
    body:
      'Nobody collided. Processes that cannot enter are asleep in a BLOCKED queue instead of wasting CPU.',
    note: 'This is mutual exclusion demonstrated by the system, not just claimed on a slide.',
    action: { mode: 'semaphore', play: false, seek: 0.5 },
  },
  {
    title: 'Compare the other fixes',
    body:
      "Test-and-Set and Peterson's spin while they wait. Semaphore and Monitor sleep. Try keys 1–5 or the tabs above.",
    note: "Peterson's is software-only and correct for exactly two processes, so its counts lock to 1 / 1.",
  },
  {
    title: 'You are ready',
    body:
      'Drag the timeline at the bottom to replay any moment. Space runs, R resets, and Expert view shows the full event log and lock state.',
    note: 'That is the whole demo — the race, the fix, and the proof.',
  },
]
