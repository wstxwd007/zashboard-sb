export const MAX_LOG_RETENTION = 9999

export const normalizeLogLimit = (value: number): number =>
  Number.isFinite(value) ? Math.min(MAX_LOG_RETENTION, Math.max(0, Math.trunc(value))) : 1000

// A burst can contain far more messages than the configured display history.
// Keep only the newest possible retained entries; insertion never shifts an array.
export const createLogBuffer = <T>() => {
  let items: T[] = []
  let next = 0
  let count = 0
  return {
    push(value: T) {
      items[next] = value
      next = (next + 1) % MAX_LOG_RETENTION
      count = Math.min(count + 1, MAX_LOG_RETENTION)
    },
    drain(limit: number): T[] {
      const length = Math.min(count, normalizeLogLimit(limit))
      const result: T[] = []
      for (let i = 1; i <= length; i++) {
        result.push(items[(next - i + MAX_LOG_RETENTION) % MAX_LOG_RETENTION]!)
      }
      // Release every reference, including entries outside the display limit.
      items = []
      next = 0
      count = 0
      return result
    },
  }
}

// sing-box normally sends only active snapshots. Do not build a history index on
// every tick. If an explicit closed list exists, merge in linear time by ID.
export const mergeClosedConnections = <T extends { id: string }>(
  detected: T[],
  reported: T[] | undefined,
  history: readonly T[],
  active: { has(id: string): boolean },
): T[] => {
  if (!reported?.length) return detected
  const known = new Set(history.map((item) => item.id))
  for (const item of detected) known.add(item.id)
  const result = detected.slice()
  for (const item of reported) {
    if (known.has(item.id) || active.has(item.id)) continue
    known.add(item.id)
    result.push(item)
  }
  return result
}

// Copy one bounded immutable snapshot; callers use shallowRef for publication.
export const appendBounded = <T>(history: readonly T[], sample: T, limit: number): T[] => {
  if (limit <= 0) return []
  const next = limit === 1 ? [] : history.slice(1 - limit)
  next.push(sample)
  return next
}
