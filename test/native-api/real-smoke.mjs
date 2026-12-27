// Opt-in integration test using a disposable loopback-only sing-box process.
// No production addresses, user configuration, or credentials.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { createConnection, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { probeNative } from './protocol.mjs'
import { createNativeClient } from '../../src/api/native/client.ts'
import { createNativeConnectionState } from '../../src/assembly/driver/native-connections.ts'
import { verifyDashboardBrowser } from './real-browser.mjs'

const binary = resolve(process.argv[2] || './sing-box')
const expectedVersion = process.argv[3] || '1.14.11'
const nativeOnly = process.env.ZSB_NATIVE_ONLY === '1'
const secret = randomBytes(32).toString('hex')
const clashSecret = randomBytes(32).toString('hex')
const origin = 'http://127.0.0.1:19092'
const dir = await mkdtemp(join(tmpdir(), 'zsb-native-'))
let child
let tail = ''
let exited

async function freePort() {
  const listener = createServer()
  await new Promise((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', resolve)
  })
  const port = listener.address().port
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))
  return port
}

function tcpReady(port) {
  return new Promise(resolve => {
    const socket = createConnection({ host: '127.0.0.1', port })
    const finish = value => { socket.destroy(); resolve(value) }
    socket.setTimeout(250)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

try {
  const port = await freePort()
  let clashPort = await freePort()
  while (clashPort === port) clashPort = await freePort()
  let proxyPort = await freePort()
  while (proxyPort === port || proxyPort === clashPort) proxyPort = await freePort()
  const base = `http://127.0.0.1:${port}`
  const config = join(dir, 'config.json')
  await writeFile(config, JSON.stringify({
    log: { level: 'info' },
    inbounds: [{ type: 'mixed', tag: 'test-in', listen: '127.0.0.1', listen_port: proxyPort }],
    outbounds: [{ type: 'direct', tag: 'direct' }, { type: 'direct', tag: 'direct-alt' }, { type: 'selector', tag: 'test-selector', outbounds: ['direct', 'direct-alt'], default: 'direct' }],
    route: { final: 'test-selector' },
    ...(!nativeOnly ? { experimental: { clash_api: {
      external_controller: `127.0.0.1:${clashPort}`, secret: clashSecret,
      access_control_allow_origin: [origin],
    } } } : {}),
    services: [{
      type: 'api', listen: '127.0.0.1', listen_port: port, secret,
      access_control_allow_origin: [origin], dashboard: false,
    }],
  }), { mode: 0o600 })

  const check = spawnSync(binary, ['check', '-c', config], { cwd: dir, encoding: 'utf8', timeout: 10000 })
  if (check.error || check.status !== 0) {
    throw new Error('Isolated sing-box configuration check failed: ' + (check.stderr || check.error?.message || check.status))
  }
  child = spawn(binary, ['run', '-c', config], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
  exited = new Promise(resolve => child.once('close', resolve))
  child.on('error', error => { tail = (tail + error.message).slice(-16000) })
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', data => { tail = (tail + data.toString()).slice(-16000) })
  }
  let ready = false
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null || child.signalCode !== null) break
    if (await tcpReady(port)) { ready = true; break }
    await delay(100)
  }
  assert.ok(ready, 'isolated Native listener did not become ready')
  if (nativeOnly) assert.equal(await tcpReady(clashPort), false, 'Clash listener must not exist in Native-only test')

  // Both missing and incorrect credentials must be rejected.
  for (const rejected of ['', 'invalid-test-secret']) {
    await assert.rejects(probeNative({ base, secret: rejected, samples: 1 }), /HTTP (401|403)|gRPC status (7|16)/)
  }
  // Verify the actual CORS preflight, not merely the Node client's ability to fetch.
  const cors = await fetch(base + '/daemon.StartedService/GetVersion', {
    method: 'OPTIONS',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type,x-grpc-web',
    },
    signal: AbortSignal.timeout(5000),
  })
  assert.ok(cors.ok, 'Native CORS preflight failed')
  assert.equal(cors.headers.get('access-control-allow-origin'), origin)
  const allowed = (cors.headers.get('access-control-allow-headers') || '').toLowerCase()
  for (const header of ['authorization', 'content-type', 'x-grpc-web']) {
    assert.ok(allowed.split(',').map(x => x.trim()).includes(header), `Missing CORS header: ${header}`)
  }

  // Sequential short-lived subscriptions verify basic real transport and cleanup.
  for (let i = 0; i < 2; i++) {
    const result = await probeNative({ base, secret, samples: 3 })
    assert.equal(result.version.version.replace(/^sing-box\s+|^v/g, ''), expectedVersion)
    assert.ok(result.version.apiVersion > 0, 'unexpected API version')
    assert.equal(result.status.length, 3)
    assert.ok(result.status.every(x => BigInt(x.memory) > 0n))
    assert.ok(result.cancelledAfterSamples)
    console.log(JSON.stringify({
      pass: i + 1, version: result.version, samples: result.status.length,
      memoryBytes: result.status.at(-1).memory,
      goroutines: result.status.at(-1).goroutines,
    }))
  }
  // Exercise the production-intended standard client independently of the wire probe.
  const client = createNativeClient(base, secret)
  try {
    const version = await client.verify()
    if (nativeOnly && process.env.ZSB_NATIVE_BROWSER === '1') {
      const controller = new AbortController()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])
      let baseline
      let observed = false
      try {
        for await (const { group } of client.groups(signal)) {
          const item = group.find(g => g.tag === 'test-selector')?.items.find(i => i.tag === 'direct')
          if (!item) continue
          if (baseline === undefined) {
            baseline = item.urlTestTime
            await client.urlTest('test-selector', signal)
            console.log('Native URLTest accepted, waiting for fresh group data')
          } else if (item.urlTestTime > baseline) {
            console.log('Native URLTest result (ms):', item.urlTestDelay)
            assert.ok(item.urlTestDelay > 0 && item.urlTestDelay < 65535)
            observed = true
            break
          }
        }
        assert.ok(observed, 'Missing asynchronous Native URLTest result')
      } finally {
        controller.abort()
      }
    }
    assert.equal(version.apiVersion, 4)
    assert.equal(version.version, expectedVersion)
    const statusController = new AbortController()
    let count = 0
    try {
      for await (const status of client.status(statusController.signal)) {
        assert.equal(typeof status.memory, 'bigint')
        assert.ok(status.memory > 0n)
        if (++count === 3) break
      }
      assert.equal(count, 3)
    } finally {
      statusController.abort()
    }
    const state = createNativeConnectionState()
    const stream = state.begin()
    const connectionController = new AbortController()
    try {
      let reset = false
      for await (const events of client.connections(connectionController.signal)) {
        assert.equal(events.reset, true)
        assert.equal(stream.apply(events), true)
        assert.equal(state.snapshot().phase, 'ready')
        reset = true
        break
      }
      assert.ok(reset, 'Missing initial connection reset')
    } finally {
      connectionController.abort()
      stream.stop()
    }
    console.log('PASS: standard ConnectRPC GetVersion, status and connection reset')
  } finally {
    client.dispose()
  }
  console.log('PASS: isolated Native API authentication, CORS preflight, GetVersion and SubscribeStatus')
  if (process.env.ZSB_NATIVE_BROWSER === '1') {
    await verifyDashboardBrowser({ origin, base, secret, clashPort, clashSecret, proxyPort, nativeOnly })
  }
} catch (error) {
  // Never print a generated token, even if the tested process echoes it.
  console.error(String(error?.stack || error).replaceAll(secret, '[redacted]').replaceAll(clashSecret, '[redacted]'))
  if (tail) console.error(tail.replaceAll(secret, '[redacted]').replaceAll(clashSecret, '[redacted]'))
  process.exitCode = 1
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM')
    await Promise.race([exited, delay(2000)])
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL')
      await exited
    }
  }
  await rm(dir, { recursive: true, force: true })
}
