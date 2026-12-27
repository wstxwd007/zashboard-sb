// Real core, loopback only; Linux process CPU/RSS, not browser CPU or wire-level bytes.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { createServer, createConnection } from 'node:net'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createNativeClient } from '../../src/api/native/client.ts'

assert.equal(process.platform, 'linux')
const binary = resolve(process.argv[2] || './sing-box')
const output = resolve(process.argv[3] || 'native-resource.json')
const hz = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }).trim())
assert.ok(Number.isFinite(hz) && hz > 0)
const version = execFileSync(binary, ['version'], { encoding: 'utf8' })
assert.match(version, /sing-box version 1\.14\.11(?:\s|$)/)
const N = 8, payload = Buffer.alloc(16384, 65), rounds = 16, period = 500
const auth = () => randomBytes(32).toString('hex')
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const modes = ['clash', 'hybrid', 'native']
const all = []
const freePort = async () => {
  const s = createServer()
  await new Promise((ok, fail) => { s.once('error', fail); s.listen(0, '127.0.0.1', ok) })
  const port = s.address().port
  await new Promise(ok => s.close(ok))
  return port
}
const ready = port => new Promise(ok => {
  const s = createConnection({ host: '127.0.0.1', port })
  const finish = result => { s.destroy(); ok(result) }
  s.setTimeout(200)
  s.once('connect', () => finish(true))
  s.once('error', () => finish(false))
  s.once('timeout', () => finish(false))
})
async function snapshot(pid) {
  const [stat, status] = await Promise.all([
    readFile('/proc/' + pid + '/stat', 'utf8'),
    readFile('/proc/' + pid + '/status', 'utf8'),
  ])
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  const rss = Number(status.match(/^VmRSS:\s+(\d+)\s+kB/m)?.[1]) * 1024
  assert.ok(Number.isFinite(rss) && rss > 0)
  return { ticks: Number(fields[11]) + Number(fields[12]), rss, at: performance.now() }
}
async function phase(pid, traffic, counts, byteCounts) {
  const before = await snapshot(pid), samples = [before.rss]
  const messages0 = { ...counts }, bytes0 = { ...byteCounts }
  let stop = false
  let sampleError
  const sampling = (async () => {
    while (!stop) {
      await delay(1000)
      if (stop) break
      try { samples.push((await snapshot(pid)).rss) } catch (e) { sampleError = e; break }
    }
  })()
  let loadBytes = 0, after
  try {
    if (traffic) loadBytes = await traffic()
    else await delay(rounds * period)
    after = await snapshot(pid)
    samples.push(after.rss)
  } finally { stop = true; await sampling }
  if (sampleError) throw sampleError
  const elapsed = (after.at - before.at) / 1000
  const diff = (now, old) => Object.fromEntries(Object.keys(now).map(k => [k, now[k] - (old[k] || 0)]))
  return { elapsedSeconds: elapsed, cpuSeconds: (after.ticks - before.ticks) / hz,
    cpuPercentOneCore: 100 * (after.ticks - before.ticks) / hz / elapsed,
    medianRssBytes: median(samples), peakSampledRssBytes: Math.max(...samples),
    echoedPayloadBytes: loadBytes, messages: diff(counts, messages0), receivedApplicationBytes: diff(byteCounts, bytes0) }
}
async function openTunnel(proxyPort, address) {
  return new Promise((ok, fail) => {
    const req = request({ hostname: '127.0.0.1', port: proxyPort, method: 'CONNECT', path: address })
    req.once('error', fail)
    req.setTimeout(5000, () => req.destroy(new Error('CONNECT timeout')))
    req.once('connect', (res, socket, head) => {
      if (res.statusCode !== 200 || head.length) { socket.destroy(); fail(new Error('CONNECT failed')); return }
      socket.setTimeout(0)
      socket.on('error', () => {})
      ok(socket)
    })
    req.end()
  })
}
async function echo(socket) {
  return new Promise((ok, fail) => {
    let total = 0
    const cleanup = () => {
      clearTimeout(timer)
      socket.off('data', data)
      socket.off('close', closed)
      socket.off('error', failed)
    }
    const failed = () => { cleanup(); fail(new Error('Echo failed')) }
    const closed = failed
    const data = chunk => {
      total += chunk.length
      if (total >= payload.length) {
        cleanup()
        if (total !== payload.length) fail(new Error('Echo size mismatch'))
        else ok(total)
      }
    }
    const timer = setTimeout(failed, 5000)
    socket.on('data', data)
    socket.once('close', closed)
    socket.once('error', failed)
    socket.write(payload)
  })
}
async function run(mode, repeat) {
  const dir = await mkdtemp(join(tmpdir(), 'zsb-resource-'))
  const secret = auth(), clashSecret = auth()
  const sockets = [], peers = new Set(), tunnels = [], streams = []
  const counts = {}, bytes = {}, failures = []
  const oldFetch = globalThis.fetch
  const controller = new AbortController()
  let child, exited, client, target
  const useClash = mode !== 'native', useNative = mode !== 'clash'
  const init = key => { counts[key] = 0; bytes[key] = 0 }
  const reportFailure = key => { if (!controller.signal.aborted) failures.push(key) }
  try {
    const ports = new Set()
    while (ports.size < 3) ports.add(await freePort())
    const [nativePort, clashPort, proxyPort] = [...ports]
    const base = 'http://127.0.0.1:' + nativePort
    const clash = 'http://127.0.0.1:' + clashPort
    const config = join(dir, 'config.json')
    await writeFile(config, JSON.stringify({
      log: { level: 'info' },
      inbounds: [{ type: 'mixed', tag: 'test-in', listen: '127.0.0.1', listen_port: proxyPort }],
      outbounds: [{ type: 'direct', tag: 'direct' }, { type: 'direct', tag: 'alt' },
        { type: 'selector', tag: 'test-selector', outbounds: ['direct', 'alt'], default: 'direct' }],
      route: { final: 'test-selector' },
      ...(useClash ? { experimental: { clash_api: { external_controller: '127.0.0.1:' + clashPort, secret: clashSecret } } } : {}),
      ...(useNative ? { services: [{ type: 'api', listen: '127.0.0.1', listen_port: nativePort, secret, dashboard: false }] } : {}),
    }), { mode: 0o600 })
    execFileSync(binary, ['check', '-c', config], { cwd: dir, stdio: 'ignore', timeout: 10000 })
    child = spawn(binary, ['run', '-c', config], { cwd: dir, stdio: 'ignore' })
    child.on('error', () => reportFailure('core-spawn'))
    exited = new Promise(ok => child.once('close', ok))
    for (let i = 0; i < 80 && !await ready(proxyPort); i++) await delay(100)
    assert.ok(await ready(proxyPort), 'Proxy did not start')
    for (const [enabled, port] of [[useClash, clashPort], [useNative, nativePort]]) {
      if (enabled) for (let i = 0; i < 80 && !await ready(port); i++) await delay(100)
      assert.equal(await ready(port), enabled, 'Unexpected API listener state')
    }
    target = createServer(socket => {
      peers.add(socket)
      socket.on('error', () => {})
      socket.once('close', () => peers.delete(socket))
      socket.pipe(socket)
    })
    await new Promise((ok, fail) => { target.once('error', fail); target.listen(0, '127.0.0.1', ok) })
    const address = '127.0.0.1:' + target.address().port
    const traffic = async () => {
      try {
        for (let i = 0; i < N; i++) tunnels.push(await openTunnel(proxyPort, address))
        let received = 0
        for (let j = 0; j < rounds; j++) {
          const start = performance.now()
          const result = await Promise.all(tunnels.map(echo))
          received += result.reduce((a, b) => a + b, 0)
          await delay(Math.max(0, period - (performance.now() - start)))
        }
        assert.equal(received, N * rounds * payload.length)
        return received
      } finally { for (const s of tunnels.splice(0)) s.destroy() }
    }
    await delay(2000)
    const baselineIdle = await phase(child.pid, null, counts, bytes)
    const baselineLoad = await phase(child.pid, traffic, counts, bytes)
    await delay(2000)
    if (useNative) {
      // Count response body bytes as consumed by the standard gRPC-Web transport.
      globalThis.fetch = async (input, options) => {
        const res = await oldFetch(input, options)
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
        if (url.origin !== base || !res.body) return res
        const key = 'rpc:' + url.pathname.split('/').at(-1)
        if (!(key in bytes)) init(key)
        return new Response(res.body.pipeThrough(new TransformStream({
          transform(chunk, sink) { bytes[key] += chunk.byteLength; sink.enqueue(chunk) },
        })), { status: res.status, statusText: res.statusText, headers: res.headers })
      }
      client = createNativeClient(base, secret)
      assert.equal((await client.verify()).apiVersion, 4)
      for (const [key, open] of [
        ['SubscribeStatus', () => client.status(controller.signal)],
        ['SubscribeConnections', () => client.connections(controller.signal)],
        ['SubscribeGroups', () => client.groups(controller.signal)],
        ['SubscribeOutbounds', () => client.outbounds(controller.signal)],
        ['SubscribeLog', () => client.logs(controller.signal)],
      ]) {
        const name = 'rpc:' + key
        init(name)
        streams.push((async () => {
          try {
            for await (const message of open()) { assert.ok(message); counts[name]++ }
            reportFailure(name + ':ended')
          } catch { reportFailure(name + ':error') }
        })())
      }
    } else {
      for (const path of ['traffic', 'memory', 'connections', 'logs']) {
        const name = 'ws:' + path
        init(name)
        const url = new URL(clash.replace('http:', 'ws:') + '/' + path)
        url.searchParams.set('token', clashSecret)
        if (path === 'logs') url.searchParams.set('level', 'info')
        const ws = new WebSocket(url)
        sockets.push(ws)
        ws.addEventListener('message', e => {
          counts[name]++
          bytes[name] += typeof e.data === 'string' ? Buffer.byteLength(e.data) : e.data.size
        })
        ws.addEventListener('error', () => reportFailure(name + ':error'))
        ws.addEventListener('close', () => reportFailure(name + ':ended'))
      }
    }
    // Snapshot requests represent initial dashboard bootstrap; no periodic artificial polling.
    if (useClash) {
      for (const path of mode === 'clash' ? ['version', 'proxies', 'rules', 'configs'] : ['rules', 'configs']) {
        const res = await oldFetch(clash + '/' + path, { headers: { Authorization: 'Bearer ' + clashSecret }, signal: AbortSignal.timeout(5000) })
        assert.ok(res.ok, 'Clash bootstrap failed: ' + path)
        const name = 'http:' + path
        init(name)
        const data = await res.arrayBuffer()
        bytes[name] = data.byteLength
        counts[name] = 1
      }
    }
    const expected = useNative ? ['rpc:SubscribeStatus', 'rpc:SubscribeConnections'] : ['ws:traffic', 'ws:memory', 'ws:connections']
    for (let i = 0; i < 100 && !expected.every(k => counts[k] > 0); i++) await delay(100)
    assert.ok(expected.every(k => counts[k] > 0), 'Required subscriptions did not receive initial data')
    await delay(2000)
    const observedIdle = await phase(child.pid, null, counts, bytes)
    const observedLoad = await phase(child.pid, traffic, counts, bytes)
    assert.ok(expected.every(k => observedLoad.messages[k] > 0), 'Required subscriptions did not deliver under load')
    const log = useNative ? 'rpc:SubscribeLog' : 'ws:logs'
    assert.ok(observedLoad.messages[log] > 0, 'No actual traffic logs received')
    assert.deepEqual(failures, [], 'Unexpected subscription failure')
    return { mode, repeat, baselineIdle, baselineLoad, observedIdle, observedLoad, totalMessages: { ...counts }, totalReceivedApplicationBytes: { ...bytes } }
  } finally {
    controller.abort()
    client?.dispose()
    globalThis.fetch = oldFetch
    for (const s of sockets) s.close()
    for (const s of tunnels) s.destroy()
    for (const s of peers) s.destroy()
    if (target) await new Promise(ok => target.close(ok))
    await Promise.race([Promise.allSettled(streams), delay(2000)])
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
      await Promise.race([exited, delay(2000)])
      if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited }
    }
    await rm(dir, { recursive: true, force: true })
  }
}
try {
  // Balanced order, independent process per mode/repeat.
  for (let repeat = 0; repeat < 3; repeat++) {
    for (let offset = 0; offset < modes.length; offset++) {
      const mode = modes[(repeat + offset) % modes.length]
      const result = await run(mode, repeat + 1)
      all.push(result)
      console.log(JSON.stringify(result))
    }
  }
  const summary = Object.fromEntries(modes.map(mode => [mode,
    Object.fromEntries(['baselineIdle', 'baselineLoad', 'observedIdle', 'observedLoad'].map(name => [name,
      Object.fromEntries(['cpuPercentOneCore', 'medianRssBytes', 'peakSampledRssBytes'].map(metric =>
        [metric, median(all.filter(row => row.mode === mode).map(row => row[name][metric]))]))]))]))
  await writeFile(output, JSON.stringify({
    scope: 'Linux real core, synthetic local direct proxy; protocol client only, not browser or RouterOS. Received application bytes exclude transport framing except gRPC-Web body framing; WS payload vs gRPC-Web body are not exact wire bytes. CPU percentages use one logical core.',
    core: '1.14.11', repeats: 3, connections: N, rounds, payloadBytes: payload.length, intervalMs: period, summary, results: all,
  }, null, 2))
} catch {
  console.error('Native resource benchmark failed; no valid final report. Inspect isolated phase assertions locally.')
  process.exitCode = 1
}
