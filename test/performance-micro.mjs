// Deterministic algorithm workload, not a browser or router benchmark.
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { createLogBuffer, mergeClosedConnections } from '../src/assembly/performance-buffers.ts'

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const measure = (before, after) => {
  assert.deepEqual(after(), before())
  const old = [], next = []
  for (let i = 0; i < 7; i++) {
    for (const [fn, list] of (i % 2 ? [[after, next], [before, old]] : [[before, old], [after, next]])) {
      const start = performance.now(); fn(); list.push(performance.now() - start)
    }
  }
  return { before_ms: +median(old).toFixed(3), after_ms: +median(next).toFixed(3), repeats: 7 }
}
const oldLog = () => {
  const pending = []
  for (let i = 0; i < 100000; i++) pending.unshift(i)
  return pending.slice(0, 1000)
}
const newLog = () => {
  const pending = createLogBuffer()
  for (let i = 0; i < 100000; i++) pending.push(i)
  return pending.drain(1000)
}
const history = Array.from({ length: 500 }, (_, i) => ({ id: `history-${i}` }))
const detected = Array.from({ length: 3000 }, (_, i) => ({ id: `closed-${i}` }))
const reported = Array.from({ length: 4000 }, (_, i) => ({ id: `closed-${i + 1000}` }))
const active = new Map()
const normalSnapshots = Array.from({ length: 10000 }, (_, i) => i % 20 === 0 ? [{ id: `tick-${i}` }] : [])
const oldMerge = (local, remote) => {
  const known = new Set(history.map(item => item.id))
  const candidates = (remote ?? []).filter(item => !known.has(item.id) && !active.has(item.id))
  return local.concat(candidates.filter(item => !local.some(other => other.id === item.id)))
}
console.log(JSON.stringify({
  scope: 'synthetic JS functions only; no claim about browser CPU or heap',
  node: process.version,
  log_burst_100000: measure(oldLog, newLog),
  normal_connections_10000_ticks: measure(() => { let sum = 0; for (let i = 0; i < 10000; i++) sum += oldMerge(normalSnapshots[i], undefined).length; return sum }, () => { let sum = 0; for (let i = 0; i < 10000; i++) sum += mergeClosedConnections(normalSnapshots[i], undefined, history, active).length; return sum }),
  explicit_closed_3000_4000: measure(() => oldMerge(detected, reported), () => mergeClosedConnections(detected, reported, history, active)),
}, null, 2))
