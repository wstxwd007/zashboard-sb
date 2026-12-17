// Independent reducer for the documented sing-box 1.14.x connection event contract.
// Transport and UI adapters are deliberately separate. All wire counters stay bigint.
export interface NativeConnection {
  id: string
  createdAt: bigint
  closedAt: bigint
  uplinkTotal: bigint
  downlinkTotal: bigint
}

export interface NativeConnectionEvent<T extends NativeConnection> {
  type: 0 | 1 | 2
  id: string
  connection?: T
  uplinkDelta: bigint
  downlinkDelta: bigint
  closedAt: bigint
}

export interface NativeConnectionBatch<T extends NativeConnection> {
  reset: boolean
  events: readonly NativeConnectionEvent<T>[]
}

export interface NativeConnectionRow<T extends NativeConnection> {
  readonly connection: Readonly<T>
  // Bytes since the last server update, not an assumed bytes/second rate.
  readonly uplinkDelta: bigint
  readonly downlinkDelta: bigint
  readonly finalTotalsKnown: boolean
}

type Phase = 'disconnected' | 'awaiting-reset' | 'ready' | 'desynchronized'
const maxInt64 = (1n << 63n) - 1n

function counter(value: bigint): bigint {
  if (typeof value !== 'bigint' || value < 0n || value > maxInt64) {
    throw new Error('Invalid native connection counter')
  }
  return value
}

export function createNativeConnectionState<T extends NativeConnection>(closedLimit = 1000) {
  if (!Number.isSafeInteger(closedLimit) || closedLimit < 0) {
    throw new Error('Invalid closed connection limit')
  }
  const active = new Map<string, NativeConnectionRow<T>>()
  const closed = new Map<string, NativeConnectionRow<T>>()
  let phase: Phase = 'disconnected'
  let generation = 0

  function clear() {
    active.clear()
    closed.clear()
  }

  function full(event: NativeConnectionEvent<T>): T {
    const connection = event.connection
    if (!connection || connection.id !== event.id) {
      throw new Error('Missing or mismatched native connection metadata')
    }
    counter(connection.createdAt)
    counter(connection.closedAt)
    counter(connection.uplinkTotal)
    counter(connection.downlinkTotal)
    return connection
  }

  function row(
    connection: T,
    uplinkDelta = 0n,
    downlinkDelta = 0n,
    finalTotalsKnown = false,
  ): NativeConnectionRow<T> {
    return Object.freeze({
      connection: Object.freeze({ ...connection }),
      uplinkDelta,
      downlinkDelta,
      finalTotalsKnown,
    })
  }

  function reduce(event: NativeConnectionEvent<T>) {
    if (!event.id) throw new Error('Missing native connection id')
    const existing = active.get(event.id)
    switch (event.type) {
      case 0: {
        // Initial RESET contains both live and already closed connections.
        const connection = full(event)
        if (connection.closedAt > 0n) {
          active.delete(event.id)
          closed.set(event.id, row(connection, 0n, 0n, true))
        } else {
          if (closed.has(event.id)) throw new Error('Closed connection reappeared as active')
          // NEW carries authoritative totals, never accumulate it a second time.
          active.set(event.id, row(connection))
        }
        return
      }
      case 1: {
        if (!existing) throw new Error('Update without active connection; reset required')
        const uplinkDelta = counter(event.uplinkDelta)
        const downlinkDelta = counter(event.downlinkDelta)
        const connection = {
          ...existing.connection,
          uplinkTotal: counter(existing.connection.uplinkTotal + uplinkDelta),
          downlinkTotal: counter(existing.connection.downlinkTotal + downlinkDelta),
        } as T
        active.set(event.id, row(connection, uplinkDelta, downlinkDelta))
        return
      }
      case 2: {
        const closedAt = counter(event.closedAt)
        if (closedAt === 0n) throw new Error('Missing native close timestamp')
        active.delete(event.id)
        if (event.connection) {
          const connection = full(event)
          if (connection.closedAt !== closedAt) {
            throw new Error('Mismatched native close timestamp')
          }
          // Server supplies final authoritative totals: do not add the last delta.
          closed.set(event.id, row(connection, 0n, 0n, true))
        } else if (existing) {
          // A close without metadata has no authoritative final traffic total.
          closed.set(event.id, row({ ...existing.connection, closedAt } as T))
        }
        // A duplicate or unknown metadata-free close is harmless. Do not invent a row.
        return
      }
      default:
        throw new Error('Unknown native connection event type')
    }
  }

  function trimClosed() {
    if (closed.size <= closedLimit) return
    const ordered = [...closed.values()].sort((a, b) => {
      const x = a.connection.closedAt, y = b.connection.closedAt
      return x < y ? -1 : x > y ? 1 : 0
    })
    for (let i = 0; i < ordered.length - closedLimit; i++) {
      closed.delete(ordered[i].connection.id)
    }
  }

  return {
    begin() {
      const session = ++generation
      clear()
      phase = 'awaiting-reset'
      return {
        apply(batch: NativeConnectionBatch<T>) {
          if (session !== generation) return false
          if (phase === 'desynchronized') throw new Error('New native stream required')
          try {
            if (phase === 'awaiting-reset' && !batch.reset) {
              throw new Error('Initial native connection reset required')
            }
            if (batch.reset) clear()
            for (const event of batch.events) reduce(event)
            trimClosed()
            phase = 'ready'
            return true
          } catch (error) {
            // Do not expose a partially applied or stale snapshot.
            clear()
            phase = 'desynchronized'
            throw error
          }
        },
        stop() {
          if (session !== generation) return
          generation++
          clear()
          phase = 'disconnected'
        },
      }
    },
    snapshot() {
      return {
        phase,
        active: [...active.values()],
        closed: [...closed.values()],
      }
    },
  }
}
