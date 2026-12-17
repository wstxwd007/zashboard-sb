import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeProxyView } from '../src/assembly/driver/native-proxy-view.ts'
const member = (tag, type = 'direct', delay = 0, time = 0n) => ({ tag, type, urlTestTime: time, urlTestDelay: delay })
test('native proxy view preserves selection, member order and standalone outbounds', () => {
  const a = member('a', 'direct', 23, 1700000000n)
  const b = member('b')
  const groups = [{ tag: 'selector', type: 'selector', selected: 'b', selectable: true, items: [a, b] }]
  const map = nativeProxyView(groups, [a, b, member('standalone'), member('selector', 'selector')])
  assert.deepEqual(map.selector.all, ['a', 'b'])
  assert.equal(map.selector.now, 'b')
  assert.equal(map.selector.selectable, true)
  assert.equal(map.a.history[0].delay, 23)
  assert.deepEqual(map.b.history, [])
  assert.equal(map.standalone.type, 'direct')
})
test('unsafe names and invalid timestamps do not corrupt the map', () => {
  const map = nativeProxyView([], [member('__proto__'), member('bad', 'direct', 1, 9223372036854775807n)])
  assert.equal(Object.getPrototypeOf(map), null)
  assert.equal(map.__proto__.name, '__proto__')
  assert.deepEqual(map.bad.history, [])
})
