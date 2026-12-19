import test from 'node:test'
import assert from 'node:assert/strict'
import { planOwnership, dispatchOwned, capabilities } from '../src/assembly/driver/capability-routing.ts'
import { createSharedStatus } from '../src/assembly/driver/shared-status.ts'
import { pairingReady } from '../src/helper/backend-pairing.ts'
import { runNativeStream } from '../src/assembly/driver/native-stream.ts'
import { createNativeBatch } from '../src/assembly/driver/native-batch.ts'
import { setTimeout as pause } from 'node:timers/promises'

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


test('retries drain the old transport first and cancellation stops pending work', async () => {
  const owner = new AbortController()
  let active = 0, peak = 0, opens = 0
  const received = []
  let replacement
  const config = {
    signal: owner.signal, delayMs: 1,
    async *open(signal) {
      peak = Math.max(peak, ++active)
      const attempt = ++opens
      try {
        yield attempt
        if (attempt === 1) throw new Error('network')
        if (!signal.aborted) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
        yield -1
      } finally {
        await pause(3)
        active--
      }
    },
    interrupted: retry => assert.ok(retry),
    receive(value, first) {
      assert.equal(first, true)
      received.push(value)
      if (value === 2) replacement = runNativeStream('replace', config)
      if (value === 3) owner.abort()
    },
  }
  await runNativeStream('replace', config)
  await replacement
  assert.deepEqual(received, [1, 2, 3])
  assert.equal(peak, 1)
  assert.equal(active, 0)
})

test('auth failures never loop and cancelled backoff never reopens', async () => {
  for (const code of [7, 16, 14]) {
    const owner = new AbortController()
    let opens = 0
    await runNativeStream('stop', {
      signal: owner.signal, delayMs: 1,
      async *open() { opens++; throw Object.assign(new Error(), { code }) },
      receive: assert.fail,
      interrupted(retry) {
        assert.equal(retry, code === 14)
        if (retry) owner.abort()
      },
    })
    assert.equal(opens, 1)
  }
})

test('status watchdog retries a stalled stream while idle event streams stay open', async () => {
  for (const heartbeat of [true, false]) {
    const owner = new AbortController()
    let opens = 0
    const task = runNativeStream('watchdog', {
      signal: owner.signal, heartbeat, delayMs: 1, timeoutMs: 8,
      async *open(signal) {
        yield ++opens
        if (!signal.aborted) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
      },
      receive(n) { if (n === 2) owner.abort() },
      interrupted(retry) { assert.ok(heartbeat && retry) },
    })
    await pause(60)
    owner.abort()
    await task
    assert.equal(opens, heartbeat ? 2 : 1)
  }
})

const leaf = (tag, urlTestTime = 1n, type = 'socks') => ({ tag, type, urlTestTime, urlTestDelay: 32 })
test('Native global tests deduplicate leaves and hold both slots past async RPC acknowledgement', async () => {
  const calls = []
  const batch = createNativeBatch(async tag => { calls.push(tag) }, 500)
  const items = [leaf('a'), leaf('b'), leaf('c'), leaf('a'), leaf('group'), leaf('deny', 1n, 'block')]
  batch.update(items)
  const done = batch.run([{ tag: 'group' }], () => {})
  await pause(5)
  assert.deepEqual(calls, ['a', 'b'])
  assert.equal(await batch.run([], () => {}), undefined)
  batch.update(items)
  await pause(5)
  assert.deepEqual(calls, ['a', 'b'])
  batch.update([leaf('a', 2n), leaf('b'), leaf('c')])
  await pause(5)
  assert.deepEqual(calls, ['a', 'b', 'c'])
  batch.update([leaf('a', 2n), leaf('b', 0n), leaf('c', 2n)])
  assert.deepEqual(await done, { total: 3, success: 2, failed: 1 })
  assert.equal(batch.busy(), false)
})

test('Native global timeout and cancellation release slots without dispatching stale work', async () => {
  let sent = 0
  const batch = createNativeBatch(async () => { sent++ }, 15)
  batch.update([leaf('a')])
  assert.deepEqual(await batch.run([], () => {}), { total: 1, success: 0, failed: 1 })
  batch.update([leaf('b'), leaf('c'), leaf('d')])
  const result = batch.run([], assert.fail)
  batch.cancel()
  assert.equal(await result, undefined)
  assert.equal(sent, 3)
  assert.equal(batch.busy(), false)
})

import { Code, ConnectError } from '@connectrpc/connect'
import { verifyNativeStartup } from '../src/assembly/driver/native-startup.ts'

test('startup recovers serially and stops on exhausted retries', async () => {
  let calls = 0
  const verify = async () => {
    if (++calls <= 2) throw new ConnectError('offline', Code.Unavailable)
    return 'ready'
  }
  assert.equal(await verifyNativeStartup(verify, () => true, [1, 1]), 'ready')
  assert.equal(calls, 3)
  calls = 0
  await assert.rejects(verifyNativeStartup(verify, () => true, [1]), /offline/)
  assert.equal(calls, 2)
})

test('startup never retries denied, incompatible or superseded sessions', async () => {
  for (const error of [new ConnectError('denied', Code.Unauthenticated), new ConnectError('denied', Code.PermissionDenied), new Error('version')]) {
    let calls = 0
    await assert.rejects(verifyNativeStartup(async () => { calls++; throw error }, () => true, [1]), error)
    assert.equal(calls, 1)
  }
  let calls = 0
  let current = true
  const pending = verifyNativeStartup(async () => {
    calls++
    throw new ConnectError('offline', Code.Unavailable)
  }, () => current, [5])
  await Promise.resolve()
  current = false
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(calls, 1)
})
