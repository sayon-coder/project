import type { ModeId } from '../engine/types'

export interface GuideAction {
  mode?: ModeId
  reset?: boolean
  play?: boolean
  speed?: number
  /** Position in the timeline as a ratio from 0 to 1. */
  seek?: number
}

export interface GuideStep {
  eyebrow: string
  title: string
  body: string
  why: string
  action?: GuideAction
}

/** A manual, predictable lesson. It never changes steps without the user's input. */
export const GUIDE_STEPS: GuideStep[] = [
  {
    eyebrow: 'Step 1 of 6 · Understand the idea',
    title: 'One shared shelf. Many people using it.',
    body: 'Producers add items to the buffer. Consumers take items away. The buffer is shared, so two processes must not change it at the same time.',
    why: 'This shared area is called the critical section. Synchronization is the set of rules that protects it.',
    action: { mode: 'none', reset: true, play: false, speed: 9 },
  },
  {
    eyebrow: 'Step 2 of 6 · See the problem',
    title: 'Run the system with no protection.',
    body: 'Watch the producers and consumers work without taking turns. The run is intentionally unsafe so that the race condition becomes visible.',
    why: 'Look for two processes entering the shared area together, overwritten items, and the verifier changing to an issue state.',
    action: { mode: 'none', reset: true, play: true, speed: 18 },
  },
  {
    eyebrow: 'Step 3 of 6 · Understand the fault',
    title: 'The processes collided.',
    body: 'More than one process can reach the shared buffer together. They can read the same position, overwrite an item, or make the item count incorrect.',
    why: 'This is a race condition: the result depends on the order in which processes happen to run.',
    action: { mode: 'none', play: false, seek: 0.28 },
  },
  {
    eyebrow: 'Step 4 of 6 · Apply a solution',
    title: 'Protect the buffer with a semaphore.',
    body: 'A mutex lets only one process update the shared buffer at a time. Two counting semaphores track free spaces and available items.',
    why: 'When a process cannot continue, it waits instead of repeatedly checking the lock.',
    action: { mode: 'semaphore', reset: true, play: true, speed: 18 },
  },
  {
    eyebrow: 'Step 5 of 6 · Check the result',
    title: 'The protected run stays consistent.',
    body: 'The same seed and process setup are used. Now the synchronization rules prevent overlapping access and keep the buffer within its limits.',
    why: 'The checks are evidence: one process at a time, valid buffer counts, intact items, a balanced ledger, and no overwritten items.',
    action: { mode: 'semaphore', play: false, seek: 0.5 },
  },
  {
    eyebrow: 'Step 6 of 6 · Explore independently',
    title: 'Compare all five synchronization methods.',
    body: 'Choose a method from the tabs above. Each method protects the shared buffer differently, and the live explanation tells you what to look for.',
    why: 'Switch to Detailed view when you want to inspect lock ownership, counters, waiting queues, and the event trace.',
  },
]
