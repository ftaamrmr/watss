// Asia/Riyadh observes UTC+03:00 year-round. Use UTC getters on the
// shifted clock only. Database timestamps remain unshifted instants.
export const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000

export function riyadhClock(instant: Date) {
  return new Date(instant.getTime() + RIYADH_OFFSET_MS)
}

export function riyadhMinutes(instant: Date) {
  const clock = riyadhClock(instant)
  return clock.getUTCHours() * 60 + clock.getUTCMinutes()
}
