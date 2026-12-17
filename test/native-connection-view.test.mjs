import test from 'node:test'
import assert from 'node:assert/strict'
import { splitNativeAddress, toConnectionView } from '../src/assembly/driver/native-connection-view.ts'

const connection = {
  id: 'a', createdAt: 1700000000000n, closedAt: 0n, uplinkTotal: 100n, downlinkTotal: 200n,
  source: '[2001:db8::1]:54321', destination: 'example.test:443', domain: 'example.test',
  inboundType: 'mixed', inbound: 'proxy', network: 'tcp', user: 'test',
  chainList: ['direct'], outboundType: 'direct', rule: '',
}
test('native endpoints preserve IPv6 and domain address boundaries', () => {
  assert.deepEqual(splitNativeAddress('2001:db8::1'), ['2001:db8::1', ''])
  assert.deepEqual(splitNativeAddress('[::1]:80'), ['::1', '80'])
  assert.deepEqual(splitNativeAddress('example.test:443'), ['example.test', '443'])
})
test('native view keeps totals, metadata, closed final status and filters DNS', () => {
  const row = { connection, uplinkDelta: 10n, downlinkDelta: 20n, finalTotalsKnown: false }
  const view = toConnectionView(row)
  assert.equal(view.metadata.sourceIP, '2001:db8::1')
  assert.equal(view.metadata.destinationPort, '443')
  assert.equal(view.upload, 100)
  assert.equal(view.downloadSpeed, 20)
  assert.equal(view.rule, 'final')
  const closed = toConnectionView({ ...row, connection: { ...connection, closedAt: 1700000001000n } })
  assert.equal(closed.downloadSpeed, 0)
  assert.equal(closed.nativeFinalTotalsKnown, false)
  assert.equal(toConnectionView({ ...row, connection: { ...connection, outboundType: 'dns' } }), undefined)
})
