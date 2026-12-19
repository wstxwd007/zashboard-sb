// Actual built dashboard, actual local sing-box, actual Chromium cross-origin requests.
// Secrets are ephemeral; do not put them in URLs or logs.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { request } from 'node:http'
import { connectBrowser, waitFor, sleep } from '../lib/cdp.mjs'
import { launchChrome } from '../lib/chrome.mjs'
import { findFreePort } from '../lib/ports.mjs'
import { serveDirectory } from '../lib/static-server.mjs'
import { createNativeClient } from '../../src/api/native/client.ts'

async function testConnectionTraffic(page, proxyPort) {
  const peers = new Set()
  const target = createServer(socket => {
    peers.add(socket)
    socket.on('error', () => {})
    socket.once('close', () => peers.delete(socket))
    socket.pipe(socket)
  })
  await new Promise((resolve, reject) => {
    target.once('error', reject)
    target.listen(0, '127.0.0.1', resolve)
  })
  const address = '127.0.0.1:' + target.address().port
  let tunnel
  try {
    await page.evaluate("location.hash = '#/connections'")
    const ready = await waitFor(() => page.evaluate("document.querySelector('[data-native-connections]')?.dataset.nativeConnections === 'connected' && !!document.querySelector('table')"), { timeout: 15000 })
    assert.notEqual(ready, null, 'Native connection page did not open')
    tunnel = await new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port: proxyPort, method: 'CONNECT', path: address })
      req.on('error', reject)
      req.setTimeout(5000, () => req.destroy(new Error('Local CONNECT timeout')))
      req.on('connect', (res, socket) => {
        if (res.statusCode !== 200) { socket.destroy(); reject(new Error('Local CONNECT rejected')); return }
        socket.setTimeout(0)
        resolve(socket)
      })
      req.end()
    })
    tunnel.on('error', () => {})
    const closed = new Promise(resolve => tunnel.once('close', resolve))
    const data = Buffer.alloc(32768, 65)
    await new Promise((resolve, reject) => {
      let received = 0
      const timer = setTimeout(() => reject(new Error('Local echo timeout')), 5000)
      tunnel.on('data', chunk => {
        received += chunk.length
        if (received >= data.length) { clearTimeout(timer); resolve() }
      })
      tunnel.write(data)
    })
    const row = await waitFor(() => page.evaluate(`[...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes(${JSON.stringify(address)}) && r.querySelector('[data-connection-close]'))`), { timeout: 15000 })
    assert.notEqual(row, null, 'Real proxied connection not rendered')
    await sleep(1300)
    const countBefore = await page.evaluate('window.__zsbRequests.closeNative')
    await page.evaluate(`[...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes(${JSON.stringify(address)})).querySelector('[data-connection-close]').click()`)
    const closedInTime = await Promise.race([closed.then(() => true), sleep(10000).then(() => false)])
    assert.equal(closedInTime, true, 'Closing Native connection did not close the real tunnel')
    const removed = await waitFor(() => page.evaluate(`![...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes(${JSON.stringify(address)}) && r.querySelector('[data-connection-close]'))`), { timeout: 10000 })
    assert.notEqual(removed, null, 'Closed connection remains in active list')
    assert.equal(await page.evaluate('window.__zsbRequests.closeNative'), countBefore + 1)
    assert.equal(await page.evaluate('window.__zsbRequests.closeClash'), 0)
    console.log('PASS browser Native real loopback traffic and close RPC')
  } finally {
    tunnel?.destroy()
    for (const peer of peers) peer.destroy()
    await new Promise(resolve => target.close(resolve))
  }
}

export async function verifyDashboardBrowser({ origin, base, secret, clashPort, clashSecret, proxyPort, nativeOnly = false }) {
  const app = await serveDirectory(resolve('dist'), Number(new URL(origin).port))
  let chrome
  let browser
  try {
    // Retry only browser startup, never an assertion or RPC mutation.
    for (let attempt = 0; attempt < 2; attempt++) {
      const debugPort = await findFreePort()
      try {
        chrome = await launchChrome({ port: debugPort, args: process.platform === 'win32' ? [] : ['--no-sandbox', '--disable-dev-shm-usage'] })
        browser = await connectBrowser(debugPort)
        break
      } catch (error) {
        await chrome?.close()
        chrome = undefined
        if (attempt === 1) throw error
        console.warn('Retrying isolated Chrome startup')
      }
    }
    for (const mode of nativeOnly ? ['native-only'] : ['native', 'native-connections', 'fallback', 'clash']) {
      const page = await browser.newPage()
      const backend = nativeOnly ? {
        uuid: 'native-browser-test', type: 'native', nativeSchema: 1, protocol: 'http', host: '127.0.0.1',
        port: new URL(base).port, secondaryPath: '', label: 'Native only', password: secret,
      } : {
        uuid: 'native-browser-test', type: 'clash', protocol: 'http', host: '127.0.0.1',
        port: String(clashPort), secondaryPath: '', label: 'Local test', password: clashSecret,
        ...(mode !== 'clash' ? { nativeMetrics: { endpoint: base, secret: mode === 'fallback' ? 'wrong-test-secret' : secret, paired: true, connections: mode === 'native-connections', logs: mode === 'native-connections', proxies: mode === 'native-connections' } } : {}),
      }
      try {
        await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
          if (location.origin !== ${JSON.stringify(origin)}) return
          if (!${JSON.stringify(nativeOnly)}) {
            localStorage.setItem('setup/api-list', ${JSON.stringify(JSON.stringify([backend]))})
            localStorage.setItem('setup/active-uuid', 'native-browser-test')
          } else if (!sessionStorage.getItem('zsb-native-test-init')) {
            localStorage.removeItem('setup/api-list')
            localStorage.removeItem('setup/active-uuid')
            sessionStorage.setItem('zsb-native-test-init', '1')
          }
          window.__zsbRequests = { status: 0, traffic: 0, memory: 0, connections: 0, nativeConnections: 0, closeNative: 0, closeClash: 0, nativeLogs: 0, clashLogs: 0, nativeGroups: 0, nativeOutbounds: 0, nativeSelect: 0, clashSelect: 0, nativeNonRpc: 0 }
          window.__streams = new Map()
          window.__overlap = []
          window.__urlTests = 0
          window.__allTestTags = []
          const originalFetch = window.fetch
          window.fetch = function(input, init) {
            const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href)
            if (url.origin === ${JSON.stringify(base)} && !url.pathname.startsWith('/daemon.StartedService/')) window.__zsbRequests.nativeNonRpc++
            if (url.pathname.endsWith('/SubscribeStatus')) window.__zsbRequests.status++
            if (url.pathname.endsWith('/SubscribeConnections')) window.__zsbRequests.nativeConnections++
            if (url.pathname.endsWith('/CloseConnection')) window.__zsbRequests.closeNative++
            if (url.pathname.endsWith('/SubscribeLog')) window.__zsbRequests.nativeLogs++
            if (url.pathname.endsWith('/SubscribeGroups')) window.__zsbRequests.nativeGroups++
            if (url.pathname.endsWith('/SubscribeOutbounds')) window.__zsbRequests.nativeOutbounds++
            if (url.pathname.endsWith('/SelectOutbound')) window.__zsbRequests.nativeSelect++
            const method = url.pathname.split('/').pop()
            if (method === 'URLTest') {
              window.__urlTests++
              const bytes = new Uint8Array(init.body)
              // Test tags are short ASCII protobuf field 1 values after the gRPC-Web envelope.
              window.__allTestTags.push(new TextDecoder().decode(bytes.slice(7)))
            }
            if (method.startsWith('Subscribe')) {
              const stop = new AbortController()
              const signal = AbortSignal.any([init.signal, stop.signal])
              if (window.__streams.has(method)) window.__overlap.push(method)
              window.__streams.set(method, stop)
              signal.addEventListener('abort', () => {
                if (window.__streams.get(method) === stop) window.__streams.delete(method)
              }, { once: true })
              init = { ...init, signal }
            }
            return originalFetch.call(this, input, init)
          }
          const originalOpen = XMLHttpRequest.prototype.open
          XMLHttpRequest.prototype.open = function(method, url, ...rest) {
            if (new URL(url, location.href).origin === ${JSON.stringify(base)} && !new URL(url, location.href).pathname.startsWith('/daemon.StartedService/')) window.__zsbRequests.nativeNonRpc++
            if (String(method).toUpperCase() === 'DELETE' && /\\/connections(?:\\/|$)/.test(new URL(url, location.href).pathname)) window.__zsbRequests.closeClash++
            if (String(method).toUpperCase() === 'PUT' && new URL(url, location.href).pathname.includes('/proxies/')) window.__zsbRequests.clashSelect++
            return originalOpen.call(this, method, url, ...rest)
          }
          const OriginalWebSocket = window.WebSocket
          window.WebSocket = class extends OriginalWebSocket {
            constructor(...args) {
              const path = new URL(args[0], location.href).pathname
              if (path.endsWith('/logs')) window.__zsbRequests.clashLogs++
              for (const key of ['traffic', 'memory', 'connections']) {
                if (path.endsWith('/' + key)) window.__zsbRequests[key]++
              }
              super(...args)
            }
          }
        })()` })
        if (nativeOnly) {
          await page.goto(origin + '/#/setup')
          const formReady = await waitFor(() => page.evaluate("!!document.querySelector('[data-backend-api-type]')"), { timeout: 15000 })
          assert.notEqual(formReady, null, 'Fresh Native setup form not rendered')
          await page.evaluate("document.querySelector('[data-backend-api-type]').click()")
          const option = await waitFor(() => page.evaluate("[...document.querySelectorAll('[role=option]')].some(el => el.innerText.trim() === 'Native API')"), { timeout: 5000 })
          assert.notEqual(option, null, 'Native API option missing')
          await page.evaluate("[...document.querySelectorAll('[role=option]')].find(el => el.innerText.trim() === 'Native API').click()")
          await page.evaluate(`(() => {
            for (const [name, value] of [['backend-port', ${JSON.stringify(new URL(base).port)}], ['backend-secret', ${JSON.stringify(secret)}]]) {
              const el = document.querySelector('input[name=' + name + ']')
              el.value = value
              el.dispatchEvent(new Event('input', { bubbles: true }))
            }
          })()`)
          const online = await waitFor(() => page.evaluate("document.querySelector('[data-backend-submit]')?.disabled === false"), { timeout: 15000 })
          assert.notEqual(online, null, 'Native API setup probe did not pass')
          await page.evaluate("document.querySelector('[data-backend-submit]').click()")
          const saved = await waitFor(() => page.evaluate("location.hash.startsWith('#/proxies') && JSON.parse(localStorage.getItem('setup/api-list') || '[]').some(b => b.type === 'native' && b.nativeSchema === 1)"), { timeout: 15000 })
          assert.notEqual(saved, null, 'Native-only backend not saved after form login')
          // Reload the real application with the saved configuration rather than seed storage.
          await page.call('Page.reload', { ignoreCache: true })
          const reloaded = await waitFor(() => page.evaluate("document.querySelector('[data-native-proxies]')?.dataset.nativeProxies === 'connected'"), { timeout: 20000 })
          assert.notEqual(reloaded, null, 'Native-only backend did not restore after reload')
          console.log('PASS browser Native-only fresh setup and persisted configuration reload')
          await page.evaluate("location.hash = '#/settings?section=backend'")
        } else await page.goto(origin + '/#/settings?section=backend')
        const expected = mode === 'fallback' ? 'fallback' : 'connected'
        const ready = await waitFor(async () => {
          try {
            return await page.evaluate(mode === 'clash'
              ? 'window.__zsbRequests?.traffic === 1 && window.__zsbRequests?.memory === 1'
              : `document.querySelector('[data-native-metrics]')?.dataset.nativeMetrics === ${JSON.stringify(expected)}`)
          } catch { return false }
        }, { timeout: 40000, interval: 250 })
        assert.notEqual(ready, null, 'Dashboard did not reach expected mode: ' + mode)
        await sleep(2200)
        const counts = await page.evaluate('window.__zsbRequests')
        if (mode === 'native-connections' || nativeOnly) {
          assert.equal(counts.connections, 0)
          assert.equal(counts.nativeConnections, 1)
        } else {
          assert.ok(counts.connections >= 1, 'Existing Clash connection stream missing')
          assert.equal(counts.nativeConnections, 0)
        }
        if (mode === 'native' || mode === 'native-connections' || nativeOnly) {
          assert.equal(counts.status, 1, 'Native metrics must share one status subscription')
          assert.equal(counts.traffic, 0)
          assert.equal(counts.memory, 0)
        } else {
          assert.equal(counts.status, 0, 'No Native status subscription in fallback/Clash mode')
          assert.equal(counts.traffic, 1)
          assert.equal(counts.memory, 1)
        }
        console.log('PASS browser mode ' + mode + ': ' + JSON.stringify(counts))
        if (mode === 'native-connections' || nativeOnly) {
          assert.equal(counts.nativeLogs, 0, 'No background Native log subscription')
          assert.equal(counts.clashLogs, 0)
          await testConnectionTraffic(page, proxyPort)
          await page.evaluate("location.hash = '#/logs'")
          const logsReady = await waitFor(() => page.evaluate("document.querySelector('[data-native-logs]')?.dataset.nativeLogs === 'connected' && document.body.innerText.includes('test-in')"), { timeout: 15000 })
          assert.notEqual(logsReady, null, 'Real native proxy log not rendered')
          assert.equal(await page.evaluate('window.__zsbRequests.nativeLogs'), 1)
          await page.evaluate("window.__streams.get('SubscribeLog').abort()")
          const resumedLog = await waitFor(() => page.evaluate("window.__zsbRequests.nativeLogs === 2 && document.querySelector('[data-native-logs]')?.dataset.nativeLogs === 'connected'"), { timeout: 15000 })
          assert.notEqual(resumedLog, null, 'Log did not reconnect from reset')
          await page.evaluate("window.__streams.get('SubscribeLog').abort(); location.hash = '#/proxies'")
          await sleep(1600)
          assert.equal(await page.evaluate('window.__zsbRequests.nativeLogs'), 2, 'Delayed retry escaped the log page')
          console.log('PASS browser Native log stream and real traffic log')
          await page.evaluate("location.hash = '#/proxies'")
          const proxiesReady = await waitFor(() => page.evaluate("document.querySelector('[data-native-proxies]')?.dataset.nativeProxies === 'connected' && !!document.querySelector('[data-group-name=test-selector]')"), { timeout: 15000 })
          assert.notEqual(proxiesReady, null, 'Native selector group not rendered')
          await page.evaluate("(() => { const header = document.querySelector('[data-group-name=test-selector] .collapse-motion-header'); if (!document.querySelector('[data-proxy-node=direct-alt]') && header) header.click() })()")
          const nodesReady = await waitFor(() => page.evaluate("!!document.querySelector('[data-group-name=test-selector] [data-proxy-node=direct-alt]')"), { timeout: 15000 })
          assert.notEqual(nodesReady, null, 'Native selector member not rendered after expansion')
          await page.evaluate("document.querySelector('[data-proxy-node=direct-alt]').click()")
          const selected = await waitFor(() => page.evaluate("document.querySelector('[data-proxy-node=direct-alt]')?.dataset.proxyActive === 'true'"), { timeout: 15000 })
          assert.notEqual(selected, null, 'Native selector result not rendered')
          if (nativeOnly) {
            const observer = createNativeClient(base, secret)
            const deadline = AbortSignal.timeout(5000)
            try {
              await observer.verify(deadline)
              let confirmed = false
              for await (const batch of observer.groups(deadline)) {
                if (batch.group.some(group => group.tag === 'test-selector' && group.selected === 'direct-alt')) {
                  confirmed = true
                  break
                }
              }
              assert.ok(confirmed, 'Native selector mutation not confirmed independently')
            } finally { observer.dispose() }
            await page.evaluate("location.hash = '#/rules'")
            const redirected = await waitFor(() => page.evaluate("location.hash.startsWith('#/proxies')"), { timeout: 5000 })
            assert.notEqual(redirected, null, 'Native-only rules route must redirect')
            assert.equal(await page.evaluate('window.__zsbRequests.nativeNonRpc'), 0, 'Unexpected Clash-style HTTP request to Native API')
          } else {
            const current = await fetch('http://127.0.0.1:' + clashPort + '/proxies/test-selector', { headers: { Authorization: 'Bearer ' + clashSecret }, signal: AbortSignal.timeout(5000) })
            assert.equal((await current.json()).now, 'direct-alt')
          }
          const stopped = await waitFor(() => page.evaluate("!window.__streams.has('SubscribeLog')"), { timeout: 5000 })
          assert.notEqual(stopped, null, 'Log subscription leaked after leaving page')
          const proxyCounts = await page.evaluate('window.__zsbRequests')
          assert.equal(proxyCounts.nativeGroups, 1)
          assert.equal(proxyCounts.nativeOutbounds, 1)
          assert.equal(proxyCounts.nativeSelect, 1)
          assert.equal(proxyCounts.clashSelect, 0)
          console.log('PASS browser Native proxy groups and actual selector mutation')
          await page.evaluate("window.__streams.get('SubscribeGroups').abort()")
          const recovered = await waitFor(() => page.evaluate("window.__zsbRequests.nativeGroups === 2 && document.querySelector('[data-native-proxies]')?.dataset.nativeProxies === 'connected'"), { timeout: 15000 })
          assert.notEqual(recovered, null, 'Dropped group stream did not recover')
          await sleep(1200)
          const after = await page.evaluate('window.__zsbRequests')
          assert.equal(after.nativeGroups, 2)
          assert.equal(after.nativeOutbounds, 1)
          assert.equal(after.nativeConnections, 1)
          assert.equal(after.status, 1)
          assert.deepEqual(await page.evaluate('window.__overlap'), [])
          console.log('PASS browser isolated group reconnect, no overlapping requests, logs released')
          await page.evaluate("for (const key of ['SubscribeConnections','SubscribeStatus','SubscribeOutbounds']) window.__streams.get(key).abort()")
          const restored = await waitFor(() => page.evaluate("window.__zsbRequests.nativeConnections === 2 && window.__zsbRequests.nativeOutbounds === 2 && window.__zsbRequests.status === 2 && document.querySelector('[data-native-proxies]')?.dataset.nativeProxies === 'connected'"), { timeout: 15000 })
          assert.notEqual(restored, null, 'Simultaneous disconnect recovery failed')
          await page.evaluate("location.hash = '#/connections'")
          assert.notEqual(await waitFor(() => page.evaluate("document.querySelector('[data-native-connections]')?.dataset.nativeConnections === 'connected'"), { timeout: 10000 }), null)
          await page.evaluate("location.hash = '#/settings?section=backend'")
          assert.notEqual(await waitFor(() => page.evaluate("document.querySelector('[data-native-metrics]')?.dataset.nativeMetrics === 'connected'"), { timeout: 10000 }), null)
          await page.evaluate("location.hash = '#/proxies'")
          assert.notEqual(await waitFor(() => page.evaluate("document.querySelector('[data-native-proxies]')?.dataset.nativeProxies === 'connected'"), { timeout: 10000 }), null)
          assert.deepEqual(await page.evaluate('window.__overlap'), [])
          assert.deepEqual(await page.evaluate('[...window.__streams.keys()].sort()'), ['SubscribeConnections','SubscribeGroups','SubscribeOutbounds','SubscribeStatus'])
          console.log('PASS browser concurrent recovery, 4 live Native streams outside logs')

          if (nativeOnly) {
            await page.evaluate("document.querySelector('[data-latency-all]').click()")
            const finished = await waitFor(() => page.evaluate("window.__urlTests === 2 && document.querySelector('[data-latency-all]')?.disabled === false"), { timeout: 40000 })
            assert.notEqual(finished, null, 'Native global URLTest did not finish both leaves')
            assert.equal(await page.evaluate('window.__urlTests'), 2)
            assert.deepEqual(await page.evaluate('window.__allTestTags.sort()'), ['direct','direct-alt'])
            console.log('PASS browser Native global test: two distinct leaves, no selector RPC')
          }
        } else {
          assert.equal(counts.nativeLogs, 0)
          assert.equal(counts.clashLogs, 1)
        }
      } finally {
        await page.close()
      }
    }
  } finally {
    browser?.close()
    await chrome?.close()
    await app.close()
  }
}
