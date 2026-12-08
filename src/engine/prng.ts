export type Rng = () => number

/** Small, fast, seedable PRNG. Same seed and stream -> same values. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A stateless random sample. It lets the scheduler and each process have
 * independent deterministic streams, so one mode cannot consume another
 * mode's random numbers merely because it blocked for a different duration.
 */
export function randomFor(seed: number, stream: number, step: number): number {
  const mixed =
    (seed >>> 0) ^
    Math.imul((stream + 1) >>> 0, 0x9e3779b1) ^
    Math.imul((step + 1) >>> 0, 0x85ebca77)
  return mulberry32(mixed >>> 0)()
}

/** In-place Fisher-Yates, retained for deterministic utility use. */
export function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = items[i]
    items[i] = items[j]
    items[j] = tmp
  }
  return items
}
