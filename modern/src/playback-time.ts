/** Wall-clock estimate if playback continues from its current position and speed. */
export function playbackEnd(total: number, position: number, rate: number, now = Date.now()): number | undefined {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(position) || !Number.isFinite(rate) || rate <= 0 || !Number.isFinite(now)) return;
  return now + Math.max(0, total - Math.max(0, position)) / rate * 1000;
}
