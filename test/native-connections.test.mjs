import test from 'node:test'
import assert from 'node:assert/strict'
import { createNativeConnectionState } from '../src/assembly/driver/native-connections.ts'

const conn = (id, up = 0n, down = 0n, closedAt = 0n) => ({
  id, createdAt: 100n, closedAt, uplinkTotal: up, downlinkTotal: down, domain: 'example.test',
})
const event = (type, id, rest = {}) => ({
  type, id, uplinkDelta: 0n, downlinkDelta: 0n, closedAt: 0n, ...rest,
})
const fresh = connection => event(0, connection.id, { connection })
const delta = (id, up, down) => event(1, id, { uplinkDelta: up, downlinkDelta: down })
const close = (id, at, connection) => event(2, id, { closedAt: at, connection })
const batch = (events, reset = false) => ({ reset, events })

test('initial reset separates active and closed connections and preserves bigint counters', () => {
  const state = createNativeConnectionState()
  const stream = state.begin()
  const big = 9007199254740993n
  assert.equal(state.snapshot().phase, 'awaiting-reset')
  stream.apply(batch([fresh(conn('a', big)), fresh(conn('b', 7n, 8n, 150n))], true))
  const before = state.snapshot()
  stream.apply(batch([delta('a', 9n, 5n)]))
  const after = state.snapshot()
  assert.equal(after.phase, 'ready')
  assert.equal(after.active[0].connection.uplinkTotal, big + 9n)
  assert.equal(after.active[0].connection.downlinkTotal, 5n)
  assert.equal(after.active[0].uplinkDelta, 9n)
  assert.equal(before.active[0].connection.uplinkTotal, big)
  assert.equal(after.closed[0].finalTotalsKnown, true)
  stream.apply(batch([delta('a', 0n, 0n)]))
  assert.equal(state.snapshot().active[0].uplinkDelta, 0n)
  assert.equal(state.snapshot().active[0].connection.uplinkTotal, big + 9n)
})

test('full NEW is authoritative and close with metadata replaces totals without double counting', () => {
  const state = createNativeConnectionState()
  const stream = state.begin()
  stream.apply(batch([fresh(conn('a', 10n, 20n))], true))
  stream.apply(batch([delta('a', 5n, 6n), fresh(conn('a', 15n, 26n))]))
  assert.equal(state.snapshot().active[0].connection.uplinkTotal, 15n)
  stream.apply(batch([close('a', 200n, conn('a', 18n, 29n, 200n))]))
  assert.equal(state.snapshot().active.length, 0)
  assert.equal(state.snapshot().closed[0].connection.uplinkTotal, 18n)
  assert.equal(state.snapshot().closed[0].finalTotalsKnown, true)
  stream.apply(batch([close('a', 200n)]))
  assert.equal(state.snapshot().closed.length, 1)
  assert.equal(state.snapshot().closed[0].finalTotalsKnown, true)
})

test('metadata-free close is explicitly incomplete and never fabricates missing connection rows', () => {
  const state = createNativeConnectionState()
  const stream = state.begin()
  stream.apply(batch([fresh(conn('a', 3n))], true))
  stream.apply(batch([close('a', 200n), close('unknown', 201n)]))
  const snapshot = state.snapshot()
  assert.equal(snapshot.active.length, 0)
  assert.equal(snapshot.closed.length, 1)
  assert.equal(snapshot.closed[0].connection.closedAt, 200n)
  assert.equal(snapshot.closed[0].connection.uplinkTotal, 3n)
  assert.equal(snapshot.closed[0].finalTotalsKnown, false)
})

test('closed history retains the newest timestamps independent of initial snapshot order', () => {
  const state = createNativeConnectionState(2)
  const stream = state.begin()
  stream.apply(batch([
    fresh(conn('newest', 0n, 0n, 400n)), fresh(conn('old', 0n, 0n, 200n)),
    fresh(conn('middle', 0n, 0n, 300n)), fresh(conn('active')),
  ], true))
  assert.deepEqual(state.snapshot().closed.map(x => x.connection.id).sort(), ['middle', 'newest'])
  assert.equal(state.snapshot().active.length, 1)
})

test('new stream generation requires reset and rejects all old stream events and stops', () => {
  const state = createNativeConnectionState()
  const old = state.begin()
  old.apply(batch([fresh(conn('old'))], true))
  const now = state.begin()
  assert.equal(old.apply(batch([fresh(conn('stale'))], true)), false)
  old.stop()
  assert.equal(state.snapshot().phase, 'awaiting-reset')
  assert.throws(() => now.apply(batch([delta('old', 1n, 1n)])), /reset required/)
  assert.equal(state.snapshot().phase, 'desynchronized')
  assert.throws(() => now.apply(batch([], true)), /New native stream required/)
  const next = state.begin()
  next.apply(batch([fresh(conn('new'))], true))
  assert.deepEqual(state.snapshot().active.map(x => x.connection.id), ['new'])
  next.stop()
  assert.equal(state.snapshot().phase, 'disconnected')
  assert.equal(next.apply(batch([], true)), false)
})

test('unknown UPDATE and invalid counters invalidate entire state instead of exposing partial results', () => {
  const state = createNativeConnectionState()
  const stream = state.begin()
  stream.apply(batch([fresh(conn('a'))], true))
  assert.throws(() => stream.apply(batch([delta('a', 5n, 0n), delta('missing', 1n, 1n)])), /reset required/)
  assert.deepEqual(state.snapshot(), { phase: 'desynchronized', active: [], closed: [] })
  const next = state.begin()
  next.apply(batch([fresh(conn('b'))], true))
  assert.throws(() => next.apply(batch([delta('b', -1n, 0n)])), /Invalid/)
  assert.equal(state.snapshot().active.length, 0)
  const last = state.begin()
  assert.throws(() => last.apply(batch([fresh(conn('c', 1n << 63n))], true)), /Invalid/)
})

test('mismatched metadata or close timestamps are rejected', () => {
  const state = createNativeConnectionState()
  const stream = state.begin()
  assert.throws(() => stream.apply(batch([event(0, 'x', { connection: conn('y') })], true)), /mismatched/)
  const next = state.begin()
  next.apply(batch([fresh(conn('a'))], true))
  assert.throws(() => next.apply(batch([close('a', 300n, conn('a', 0n, 0n, 200n))])), /timestamp/)
})
