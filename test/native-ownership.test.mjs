import test from 'node:test'
import assert from 'node:assert/strict'
import { planOwnership, dispatchOwned, capabilities } from '../src/assembly/driver/capability-routing.ts'
import { createSharedStatus } from '../src/assembly/driver/shared-status.ts'
import { pairingReady } from '../src/helper/backend-pairing.ts'

test('Hybrid requires a nonblank endpoint and explicit same-instance confirmation', () => {
  const endpoint = 'http://127.0.0.1:9091'
  assert.equal(pairingReady(null), false)
  for (const type of ['clash', 'native']) assert.equal(pairingReady({ type }), true)
  for (const paired of [undefined, false, 'true', 1]) {
    assert.equal(pairingReady({ nativeMetrics: { endpoint, paired } }), false)
  }
  const nativeMetrics = { endpoint, paired: true }
  assert.equal(pairingReady({ nativeMetrics }), true)
  nativeMetrics.endpoint = '   '
  assert.equal(pairingReady({ nativeMetrics }), false)
  nativeMetrics.endpoint = endpoint
  nativeMetrics.paired = false
  assert.equal(pairingReady({ nativeMetrics }), false)
})

const all = new Set(capabilities)
const evidence = { native: all, clash: all }
test('Hybrid requires pairing and allocates one owner to each capability', () => {
  assert.throws(() => planOwnership('hybrid', evidence), /pairing/)
  const plan = planOwnership('hybrid', evidence, true)
  assert.equal(plan.status, 'native')
  assert.equal(plan.connections, 'native')
  assert.equal(plan.dnsQuery, 'clash')
  assert.equal(plan.customDelay, 'clash')
  assert.equal(plan.nativeUrlTest, 'native')
  assert.equal(plan.upgradeUI, 'clash')
  assert.equal(Object.keys(plan).length, capabilities.length)
  assert.ok(Object.isFrozen(plan))
})
test('Native-only and Clash-only cannot silently cross channels', () => {
  assert.equal(planOwnership('native', evidence).dnsQuery, undefined)
  assert.equal(planOwnership('clash', evidence).stun, undefined)
  assert.equal(planOwnership('native', { clash: all }).status, undefined)
  assert.equal(planOwnership('hybrid', { clash: all }, true).status, 'clash')
  assert.equal(planOwnership('hybrid', {}, true).status, undefined)
})
test('An uncertain write never falls back to the other channel', async () => {
  const calls = []
  await assert.rejects(dispatchOwned(planOwnership('hybrid', evidence, true), 'selectProxy', async channel => {
    calls.push(channel)
    throw new Error('timeout')
  }), /timeout/)
  assert.deepEqual(calls, ['native'])
  await assert.rejects(dispatchOwned({}, 'closeConnection', async () => assert.fail()), /Unavailable/)
})
const tick = () => new Promise(resolve => setImmediate(resolve))
test('Multiple consumers share one live stream; abort and restart never overlap', async () => {
  const streams = []
  let active = 0
  let peak = 0
  const errors = []
  const shared = createSharedStatus((signal, emit) => new Promise(resolve => {
    active++
    peak = Math.max(active, peak)
    streams.push({ signal, emit, finish: () => { active--; resolve() } })
  }), error => errors.push(error))
  const a = [], b = [], c = []
  const offA = shared.subscribe(x => a.push(x))
  await tick()
  streams[0].emit(1)
  const offB = shared.subscribe(x => b.push(x))
  streams[0].emit(2)
  assert.deepEqual(a, [1, 2])
  assert.deepEqual(b, [1, 2])
  offA(); offB()
  assert.equal(streams[0].signal.aborted, true)
  shared.subscribe(x => c.push(x))
  streams[0].emit(99)
  await tick()
  assert.equal(streams.length, 1)
  streams[0].finish()
  await tick()
  assert.equal(streams.length, 2)
  streams[1].emit(3)
  assert.deepEqual(c, [3])
  const done = shared.dispose()
  assert.equal(streams[1].signal.aborted, true)
  streams[1].emit(4)
  streams[1].finish()
  await done
  assert.deepEqual(c, [3])
  assert.equal(peak, 1)
  assert.deepEqual(errors, [])
  assert.throws(() => shared.subscribe(() => {}), /disposed/)
})
test('Stream failure is reported without an automatic reconnect loop', async () => {
  let calls = 0
  const errors = []
  const shared = createSharedStatus(async () => { calls++; throw new Error('offline') }, error => errors.push(error))
  shared.subscribe(() => {})
  await tick()
  await tick()
  assert.equal(calls, 1)
  assert.equal(errors.length, 1)
  await shared.dispose()
})
