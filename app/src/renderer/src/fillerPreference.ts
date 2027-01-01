const preference = 'transcript.reduceFillers'
export function reduceFillers() {
  try { return localStorage.getItem(preference) !== 'off' } catch { return true }
}
export function saveReduceFillers(enabled: boolean) {
  try { localStorage.setItem(preference, enabled ? 'on' : 'off') } catch { /* This view can still toggle. */ }
}
