// Run against a built dist or a separate local baseline static server. Only the
// synthetic mock backend is used, never a production controller or real secret.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const { values } = parseArgs({ options: {
  url: { type: 'string' },
  repeat: { type: 'string', default: '3' },
  conns: { type: 'string', default: '1000' },
  cpu: { type: 'string', default: '1' },
  seconds: { type: 'string', default: '6' },
  'assert-visibility': { type: 'boolean', default: false },
} })
const config = { repeat: Number(values.repeat), connections: Number(values.conns), cpu: Number(values.cpu), seconds: Number(values.seconds) }
for (const n of Object.values(config)) assert.ok(Number.isFinite(n) && n >= 1)
assert.ok(Number.isInteger(config.repeat) && Number.isInteger(config.connections) && config.seconds >= 3)
let appUrl
if (values.url) {
  const url = new URL(values.url)
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Only local synthetic benchmark sites are supported')
  assert.equal(url.pathname, '/', 'Serve the baseline dist at the local root URL')
  assert.ok(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash)
  appUrl = url.origin
}
const harness = await startHarness({ groups: 30, nodes: 20, connections: config.connections, appUrl })
const results = []
try {
  for (let run = 0; run < config.repeat; run++) {
    const page = await harness.openProxiesPage({ cpuThrottling: config.cpu, viewport: { width: 1440, height: 1000 }, settings: {
      'config/is-sidebar-collapsed': 'false',
      'config/number-of-charts-in-sidebar': '2',
    } })
    try {
      const ready = await waitFor(() => page.evaluate(`document.querySelectorAll('.sidebar-chart-row canvas').length >= 3`), { timeout: 15000 })
      assert.notEqual(ready, null, 'Expanded sidebar with three canvas charts required')
      await page.call('Performance.enable', {})
      // Count clearRect calls on each chart canvas: a useful redraw proxy, not total CPU.
      await page.evaluate(`(() => {
        const original = CanvasRenderingContext2D.prototype.clearRect
        window.__zsbPerfCounts = [0, 0, 0]
        const canvasRows = new WeakMap()
        CanvasRenderingContext2D.prototype.clearRect = function (...args) {
          let i = canvasRows.get(this.canvas)
          if (i === undefined) {
            const row = this.canvas.closest?.('.sidebar-chart-row')
            i = row ? Array.from(document.querySelectorAll('.sidebar-chart-row')).indexOf(row) : -1
            canvasRows.set(this.canvas, i)
          }
          if (i >= 0) window.__zsbPerfCounts[i]++
          return original.apply(this, args)
        }
      })()`)
      const measure = async (bottom) => {
        await page.evaluate(`(() => { const el = document.querySelector('.sidebar-chart-scroll'); el.scrollTop = ${bottom ? 'el.scrollHeight' : '0'} })()`)
        // Allow any in-flight animation and observer callback to settle.
        await sleep(2200)
        const geometry = await page.evaluateJson(`JSON.stringify((() => {
          const viewport = document.querySelector('.sidebar-chart-scroll').getBoundingClientRect()
          return [...document.querySelectorAll('.sidebar-chart-row')].map(el => {
            const r = el.getBoundingClientRect()
            return { visible: Math.min(r.bottom, viewport.bottom, innerHeight) - Math.max(r.top, viewport.top, 0) > 1, height: r.height }
          })
        })())`)
        assert.equal(geometry.length, 3)
        const hidden = bottom ? 0 : 2
        assert.equal(geometry[hidden].visible, false, 'Expected fully clipped chart')
        const visible = bottom ? 2 : 0
        assert.equal(geometry[visible].visible, true, 'Expected visible chart')
        await page.evaluate('window.__zsbPerfCounts = [0, 0, 0]')
        const before = Object.fromEntries((await page.call('Performance.getMetrics', {})).metrics.map(m => [m.name, m.value]))
        await sleep(config.seconds * 1000)
        const after = Object.fromEntries((await page.call('Performance.getMetrics', {})).metrics.map(m => [m.name, m.value]))
        const counts = await page.evaluateJson('JSON.stringify(window.__zsbPerfCounts)')
        if (values['assert-visibility']) {
          assert.equal(counts[hidden], 0, 'Clipped chart must not clear its canvas after settling')
          assert.ok(counts[visible] > 0, 'Visible chart must keep drawing after scrolling')
        }
        return { geometry, canvas_clear_calls: counts, task_ms: Math.round((after.TaskDuration - before.TaskDuration) * 1000), script_ms: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000), heap_used_bytes_end: after.JSHeapUsedSize }
      }
      results.push({ top: await measure(false), bottom: await measure(true) })
    } finally { await page.close() }
  }
  console.log(JSON.stringify({ scope: 'local mock browser; canvas clears are a redraw proxy; heap is a snapshot, not retained heap', config, results }, null, 2))
} finally { await harness.close() }
