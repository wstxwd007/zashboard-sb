// Actual built dashboard, actual local sing-box, actual Chromium cross-origin requests.
// Secrets are ephemeral; do not put them in URLs or logs.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { connectBrowser, waitFor, sleep } from '../lib/cdp.mjs'
import { launchChrome } from '../lib/chrome.mjs'
import { findFreePort } from '../lib/ports.mjs'
import { serveDirectory } from '../lib/static-server.mjs'

export async function verifyDashboardBrowser({ origin, base, secret, clashPort, clashSecret }) {
  const app = await serveDirectory(resolve('dist'), Number(new URL(origin).port))
  let chrome
  let browser
  try {
    const debugPort = await findFreePort()
    chrome = await launchChrome({ port: debugPort, args: ['--no-sandbox'] })
    browser = await connectBrowser(debugPort)
    for (const mode of ['native', 'fallback', 'clash']) {
      const page = await browser.newPage()
      const backend = {
        uuid: 'native-browser-test', type: 'clash', protocol: 'http', host: '127.0.0.1',
        port: String(clashPort), secondaryPath: '', label: 'Local test', password: clashSecret,
        ...(mode !== 'clash' ? { nativeMetrics: { endpoint: base, secret: mode === 'native' ? secret : 'wrong-test-secret', paired: true } } : {}),
      }
      try {
        await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
          if (location.origin !== ${JSON.stringify(origin)}) return
          localStorage.setItem('setup/api-list', ${JSON.stringify(JSON.stringify([backend]))})
          localStorage.setItem('setup/active-uuid', 'native-browser-test')
          window.__zsbRequests = { status: 0, traffic: 0, memory: 0, connections: 0 }
          const originalFetch = window.fetch
          window.fetch = function(input, init) {
            const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href)
            if (url.pathname.endsWith('/SubscribeStatus')) window.__zsbRequests.status++
            return originalFetch.call(this, input, init)
          }
          const OriginalWebSocket = window.WebSocket
          window.WebSocket = class extends OriginalWebSocket {
            constructor(...args) {
              const path = new URL(args[0], location.href).pathname
              for (const key of ['traffic', 'memory', 'connections']) {
                if (path.endsWith('/' + key)) window.__zsbRequests[key]++
              }
              super(...args)
            }
          }
        })()` })
        await page.goto(origin + '/#/settings?section=backend')
        const expected = mode === 'native' ? 'connected' : 'fallback'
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
        assert.ok(counts.connections >= 1, 'Existing Clash connection stream missing')
        if (mode === 'native') {
          assert.equal(counts.status, 1, 'Native metrics must share one status subscription')
          assert.equal(counts.traffic, 0)
          assert.equal(counts.memory, 0)
        } else {
          assert.equal(counts.status, 0, 'No Native status subscription in fallback/Clash mode')
          assert.equal(counts.traffic, 1)
          assert.equal(counts.memory, 1)
        }
        console.log('PASS browser mode ' + mode + ': ' + JSON.stringify(counts))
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
