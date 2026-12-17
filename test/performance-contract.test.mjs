import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appendBounded, createLogBuffer, MAX_LOG_RETENTION, mergeClosedConnections, normalizeLogLimit } from '../src/assembly/performance-buffers.ts'
import { observeChartVisibility } from '../src/composables/chart-visibility.ts'
import { openSingboxSocket } from '../src/api/singbox-socket.ts'

test('log buffer preserves newest first order and configured retention after wraparound', () => {
  const buffer = createLogBuffer()
  for (let i = 0; i < 25000; i++) buffer.push(i)
  assert.deepEqual(buffer.drain(4), [24999, 24998, 24997, 24996])
  assert.deepEqual(buffer.drain(MAX_LOG_RETENTION), [])
  for (let i = 0; i < MAX_LOG_RETENTION + 10; i++) buffer.push(i)
  const retained = buffer.drain(MAX_LOG_RETENTION)
  assert.equal(retained.length, MAX_LOG_RETENTION)
  assert.equal(retained[0], MAX_LOG_RETENTION + 9)
  assert.equal(retained.at(-1), 10)
  buffer.push('new')
  assert.deepEqual(buffer.drain(0), [])
  buffer.push('after')
  assert.deepEqual(buffer.drain(5), ['after'])
})

test('log retention validates persisted numeric inputs', () => {
  for (const [input, expected] of [[-5, 0], [0, 0], [10.9, 10], [999999, 9999], [NaN, 1000], [Infinity, 1000]]) {
    assert.equal(normalizeLogLimit(input), expected)
  }
})

test('ring flush matches the old newest-first merge for valid retention values', () => {
  const ring = createLogBuffer()
  let old = [], current = []
  let seq = 0
  for (const [burst, limit] of [[4, 10], [12, 10], [25000, 9999], [2, 6], [50, 0], [4, 3]]) {
    const pending = []
    for (let j = 0; j < burst; j++) { ring.push(++seq); pending.unshift(seq) }
    old = pending.concat(old).slice(0, limit)
    const newest = ring.drain(limit)
    current = newest.concat(current.slice(0, limit - newest.length))
    assert.deepEqual(current, old)
  }
})

test('closed snapshot common path does not read retained history or copy detected rows', () => {
  const detected = [{ id: 'a' }]
  const forbidden = new Proxy([], { get() { throw new Error('history must not be read') } })
  assert.equal(mergeClosedConnections(detected, undefined, forbidden, new Map()), detected)
  assert.equal(mergeClosedConnections(detected, [], forbidden, new Map()), detected)
})

test('explicit closed rows are merged in order without active, known or repeated IDs', () => {
  const detected = [{ id: 'a', data: 'local' }]
  const reported = ['a', 'b', 'c', 'd', 'd', 'e'].map(id => ({ id, data: 'remote' }))
  const history = [{ id: 'b' }]
  const active = new Map([['c', {}]])
  assert.deepEqual(mergeClosedConnections(detected, reported, history, active), [detected[0], reported[3], reported[5]])
  assert.equal(detected.length, 1)
  assert.equal(reported.length, 6)
})

test('chart history retains the last 62 samples without mutating prior snapshots', () => {
  let history = []
  for (let i = 0; i < 1000; i++) {
    const previous = history
    history = appendBounded(history, i, 62)
    assert.notEqual(history, previous)
    assert.equal(previous.at(-1), i ? i - 1 : undefined)
  }
  assert.deepEqual(history, Array.from({ length: 62 }, (_, i) => 938 + i))
  assert.deepEqual(appendBounded([1, 2], 3, 1), [3])
  assert.deepEqual(appendBounded([1, 2], 3, 0), [])
})

const withVisibilityMocks = (fallback, run) => {
  const oldDocument = globalThis.document, oldObserver = globalThis.IntersectionObserver
  const listeners = new Set()
  const instances = []
  const doc = { visibilityState: 'visible', addEventListener(_name, cb) { listeners.add(cb) }, removeEventListener(_name, cb) { listeners.delete(cb) } }
  globalThis.document = doc
  globalThis.IntersectionObserver = fallback ? undefined : class {
    constructor(cb) { this.cb = cb; instances.push(this) }
    observe(target) { this.target = target }
    disconnect() { this.disconnected = true }
    emit(ratio) { this.cb([{ target: this.target, isIntersecting: ratio >= 0, intersectionRatio: Math.max(0, ratio) }]) }
  }
  try { run({ listeners, setTab(state) { doc.visibilityState = state; for (const cb of listeners) cb() }, getObserver: () => instances.at(-1) }) }
  finally { globalThis.document = oldDocument; globalThis.IntersectionObserver = oldObserver }
}

test('chart visibility gates clipped charts and background tabs and resumes once', () => withVisibilityMocks(false, ({ listeners, setTab, getObserver }) => {
  const values = []
  const dispose = observeChartVisibility({}, value => values.push(value))
  const observer = getObserver()
  assert.deepEqual(values, [false])
  observer.emit(0); observer.emit(1); observer.emit(1)
  setTab('hidden'); observer.emit(0); observer.emit(1)
  setTab('visible'); observer.emit(0); observer.emit(0.5)
  assert.deepEqual(values, [false, true, false, true, false, true])
  dispose(); observer.emit(0); setTab('hidden')
  assert.equal(listeners.size, 0)
  assert.equal(observer.disconnected, true)
  assert.deepEqual(values, [false, true, false, true, false, true])
}))

test('chart visibility fallback draws normally and still pauses hidden tabs', () => withVisibilityMocks(true, ({ listeners, setTab }) => {
  const values = []
  const dispose = observeChartVisibility({}, value => values.push(value))
  setTab('hidden'); setTab('visible'); dispose(); setTab('hidden')
  assert.deepEqual(values, [true, false, true])
  assert.equal(listeners.size, 0)
}))

test('socket close is idempotent and disconnected socket releases callbacks', () => {
  const original = globalThis.WebSocket
  const sockets = []
  globalThis.WebSocket = class {
    constructor() { sockets.push(this); this.closes = 0 }
    close() { this.closes++ }
  }
  try {
    const socket = openSingboxSocket('ws://localhost/traffic', () => {})
    sockets[0].onclose({ code: 4401 })
    assert.equal(sockets[0].onmessage, null)
    assert.equal(sockets[0].onclose, null)
    socket.close(); socket.close()
    const next = openSingboxSocket('ws://localhost/memory', () => {})
    next.close(); next.close()
    assert.equal(sockets[1].closes, 1)
    assert.equal(sockets[1].onmessage, null)
  } finally { globalThis.WebSocket = original }
})

test('stable title hides commit; chart gate precedes options and cleans up; existing three chart contract retained', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const title = read('../src/components/settings/general/ZashboardSettings.vue')
  assert.match(title, /v\{\{ zashboardVersion \}\}/)
  assert.match(title, /v-if="showCommit"/)
  assert.match(title, /-dev/)
  const chart = read('../src/composables/use-echart.ts')
  assert.match(chart, /if \(!chart\.value \|\| !visible\.value \|\| paused\?\.value\) return/)
  assert.match(chart, /watchEffect\(render, /)
  assert.match(chart, /stopVisibility\?\.\(\)/)
  assert.doesNotMatch(chart, /watch\(options, render\)/)
  assert.match(read('../src/assembly/connections.ts'), /stopIdleWatch\?\.\(\)/)
})
