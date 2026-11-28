/**
 * Randomness is injected into the engine so it stays pure and testable.
 * - Server: createCryptoRng() (or a seeded RNG whose seed is committed/revealed for provable fairness)
 * - Tests: createScriptedRng([...]) to force exact outcomes
 * - Simulator / replays: createSeededRng(seed)
 */
export interface Rng {
  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
}

function assertMax(maxExclusive: number): void {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError(`Rng.int: maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
}

/** cyrb128 string hash -> 4x32-bit seed. */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Deterministic sfc32 PRNG. Same seed => same sequence. Not for production fairness on its own. */
export function createSeededRng(seed: string | number): Rng {
  let [a, b, c, d] = cyrb128(String(seed));
  const next = (): number => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  return {
    int(maxExclusive) {
      assertMax(maxExclusive);
      return Math.floor(next() * maxExclusive);
    },
  };
}

/** Cryptographically secure RNG with rejection sampling (no modulo bias). Use on the game server. */
export function createCryptoRng(): Rng {
  const buf = new Uint32Array(1);
  return {
    int(maxExclusive) {
      assertMax(maxExclusive);
      const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
      let x: number;
      do {
        globalThis.crypto.getRandomValues(buf);
        x = buf[0]!;
      } while (x >= limit);
      return x % maxExclusive;
    },
  };
}

/** Returns the given values in order. Throws if exhausted or a value is out of range. For tests. */
export function createScriptedRng(values: readonly number[]): Rng & { remaining(): number } {
  let i = 0;
  return {
    int(maxExclusive) {
      assertMax(maxExclusive);
      if (i >= values.length) throw new Error(`Scripted RNG exhausted after ${values.length} values`);
      const v = values[i++]!;
      if (!Number.isInteger(v) || v < 0 || v >= maxExclusive) {
        throw new RangeError(`Scripted RNG value ${v} out of range [0, ${maxExclusive})`);
      }
      return v;
    },
    remaining: () => values.length - i,
  };
}
