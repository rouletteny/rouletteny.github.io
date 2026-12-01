/**
 * Mulberry32 기반 경량 Seeded PRNG.
 * 같은 seed면 브라우저/노드 환경과 무관하게 100% 동일한 [0, 1) 난수 시퀀스를 반환한다.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 기본 시드와 구슬 id(order), 용도 salt를 섞어 구슬별 독립 시드를 만든다.
 * 배열 순회 순서나 프레임 레이트에 영향받지 않는 절대 결정론(Order-Independent Determinism)용.
 */
export function deriveSeed(baseSeed: number, id: number, salt: number): number {
  let h = (baseSeed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
