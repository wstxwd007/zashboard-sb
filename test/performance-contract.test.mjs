import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAutomaticRefresh } from '../src/assembly/automatic-refresh.ts'
import { openSingboxSocket } from '../src/api/singbox-socket.ts'

const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

test('automatic proxy reads share pending work and a short successful freshness window', async () => {
  let calls = 0
  const job = deferred()
  const gate = createAutomaticRefresh(() => { calls++; return job.promise }, 1000)
  const backend = {}
  const first = gate.run(backend)
  assert.equal(gate.run(backend), first)
  assert.equal(calls, 1)
  job.resolve()
  await first
  await gate.run(backend)
  assert.equal(calls, 1)
})

test('backend switches and session reset do not share previous requests or cache', async () => {
  const jobs = []
  const gate = createAutomaticRefresh(() => { const job = deferred(); jobs.push(job); return job.promise }, 1000)
  const a = {}, b = {}
  const old = gate.run(a)
  const next = gate.run(b)
  gate.reset()
  const current = gate.run(b)
  assert.equal(jobs.length, 3)
  jobs[0].resolve(); jobs[1].resolve()
  await Promise.all([old, next])
  assert.equal(gate.run(b), current)
  jobs[2].resolve()
  await current
  await gate.run(b)
  assert.equal(jobs.length, 3)
})

test('failed automatic reads remain retryable', async () => {
  let calls = 0
  const gate = createAutomaticRefresh(async () => { if (++calls === 1) throw new Error('offline') }, 1000)
  const backend = {}
  await assert.rejects(gate.run(backend), /offline/)
  await gate.run(backend)
  assert.equal(calls, 2)
})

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

test('stable title and backend lifecycle; automatic reads do not replace explicit refreshes', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const title = read('../src/components/settings/general/ZashboardSettings.vue')
  assert.match(title, /v\{\{ zashboardVersion \}\}/)
  assert.match(title, /v-if="showCommit"/)
  assert.match(title, /-dev/)
  assert.match(read('../src/assembly/connections.ts'), /stopIdleWatch\?\.\(\)/)
  assert.match(read('../src/assembly/session.ts'), /resetAutomaticProxyRefresh\(\)/)
  assert.match(read('../src/assembly/session.ts'), /refreshProxiesAutomatically\(\)/)
  assert.match(read('../src/views/ProxiesPage.vue'), /refreshProxiesAutomatically\(\)/)
  assert.match(read('../src/views/HomePage.vue'), /initialProbe\?\.status === 'probing'/)
  assert.match(read('../src/assembly/proxies/actions.ts'), /await fetchProxies\(\)/)
})


test('settings catalog exposes only implemented backend operations and preserves overview controls', () => {
  const source = readFileSync(new URL('../src/config/settings-items.ts', import.meta.url), 'utf8')
  const keys = Array.from(source.matchAll(/key: `\$\{SETTINGS_MENU_KEY\.backend\}\.([^`]+)`/g), match => match[1])
  assert.deepEqual(keys, ['backendSwitch', 'flushDNSCache', 'flushFakeIP', 'dnsQuery'])
  for (const key of ['numberOfChartsInSidebar', 'splitOverviewPage', 'showStatisticsWhenSidebarCollapsed']) {
    assert.ok(source.includes(`SETTINGS_MENU_KEY.overview}.${key}`))
  }
  assert.doesNotMatch(source, /SETTINGS_MENU_KEY\.general\}\.displayAllFeatures/)
  const actions = readFileSync(new URL('../src/helper/backend-actions.ts', import.meta.url), 'utf8')
  assert.match(actions, /showConfirmDialog/)
  assert.match(actions, /activeBackend.value !== backend/)
})
