import test from 'node:test'
import assert from 'node:assert/strict'
import { createLatencyResults, normalizeTestResult } from '../src/assembly/proxies/latency-results.ts'
import { readFileSync } from 'node:fs'
import { chartScrollDelta } from '../src/components/sidebar/chart-scroll.ts'

test('timeout survives replacing backend history and a later successful retest clears it', () => {
  const results = new Map()
  const session = createLatencyResults(results)
  const ticket = session.begin('node')
  session.finish(ticket, normalizeTestResult(0, true))
  assert.equal(results.get('node').status, 'timeout')
  assert.equal(results.get('node').delay, 0)
  const staleHistory = new Map([['node', 123]])
  assert.equal(results.get('node')?.delay ?? staleHistory.get('node'), 0)
  session.finish(session.begin('node'), normalizeTestResult(89))
  assert.equal(results.get('node').status, 'success')
  assert.equal(results.get('node').delay, 89)
})

test('out of order completions and previous backend sessions cannot overwrite results', () => {
  const results = new Map()
  const session = createLatencyResults(results)
  const old = session.begin('node')
  const fresh = session.begin('node')
  assert.equal(session.finish(fresh, normalizeTestResult(77)), true)
  assert.equal(session.finish(old, normalizeTestResult(0, true)), false)
  session.reset()
  assert.equal(results.size, 0)
  assert.equal(session.finish(fresh, normalizeTestResult(77)), false)
})

test('invalid, missing and zero delay are failures, not successful tests', () => {
  for (const delay of [undefined, null, 0, -1, NaN, Infinity, '15']) {
    assert.equal(normalizeTestResult(delay).status, 'failed')
  }
  assert.equal(normalizeTestResult(0, true).status, 'timeout')
  assert.equal(normalizeTestResult(15).status, 'success')
})

test('sidebar wheel supports pixel, line and page deltas in both directions', () => {
  assert.equal(chartScrollDelta(12, 0, 240), 12)
  assert.equal(chartScrollDelta(-3, 1, 240), -48)
  assert.equal(chartScrollDelta(1, 2, 240), 240)
})

test('expanded sidebar keeps three charts in original order and two by default', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const carousel = read('../src/components/sidebar/OverviewCarousel.vue')
  const settings = read('../src/store/settings.ts')
  const positions = ['SpeedCharts', 'MemoryCharts', 'ConnectionsCharts'].map((name) =>
    carousel.indexOf(`<${name} `),
  )
  assert.ok(positions[0] >= 0 && positions[0] < positions[1] && positions[1] < positions[2])
  assert.match(carousel, /@wheel\.capture="scrollCharts"/)
  assert.match(carousel, /overflow-y-auto/)
  assert.match(settings, /'config\/number-of-charts-in-sidebar',\s*2,/)
  assert.doesNotMatch(read('../src/components/sidebar/VerticalInfos.vue'), /MemoryMiniChart/)
})
