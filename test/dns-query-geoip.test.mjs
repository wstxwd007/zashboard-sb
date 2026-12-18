import test from 'node:test'
import assert from 'node:assert/strict'
import { publicDnsAddress, lookupDnsGeo } from '../src/helper/dns-query-geoip.ts'

const a = data => ({ type: 1, data })
const aaaa = data => ({ type: 28, data })

test('FakeIP, LAN, loopback, reserved and malformed answers never reach external GeoIP', async () => {
  const answers = [
    ...['198.18.0.1', '198.19.255.254', '10.0.0.1', '192.168.1.1', '172.16.0.1',
      '127.0.0.1', '0.0.0.0', '169.254.1.1', '100.64.0.1', '192.0.2.1',
      '203.0.113.1', '198.51.100.1', '224.0.0.1', '240.0.0.1', '192.0.0.1',
      '8.8.8.8/32', '8.8.8.8/path', '0x08080808', 'bad', null, 123].map(a),
    ...['::', '::1', 'fc00::1', 'fd00::1', 'fe80::1', '2001:db8::1', 'ff02::1',
      '::ffff:192.168.1.1', 'fe80::1%eth0', '2001:db8::bad/path', '8.8.8.8'].map(aaaa),
  ]
  for (const answer of answers) assert.equal(publicDnsAddress(answer), undefined, answer.data)
  let calls = 0
  const result = await lookupDnsGeo(answers, async ip => { calls++; return { ip } })
  assert.deepEqual(result, { status: 'non-public' })
  assert.equal(calls, 0)
})

test('CNAME and HTTPS records cannot be interpreted as lookup targets', async () => {
  let calls = 0
  const result = await lookupDnsGeo([{ type: 5, data: '8.8.8.8' }, { type: 65, data: '1.1.1.1' }], async ip => { calls++; return { ip } })
  assert.deepEqual(result, { status: 'no-address' })
  assert.equal(calls, 0)
})

test('mixed answers query one public address, not the FakeIP or unrelated record', async () => {
  const calls = []
  const result = await lookupDnsGeo([a('198.18.0.1'), a('8.8.8.8'), a('1.1.1.1')], async ip => {
    calls.push(ip)
    return { ip, country: 'US' }
  })
  assert.deepEqual(calls, ['8.8.8.8'])
  assert.deepEqual(result, { status: 'resolved', ip: '8.8.8.8', info: { ip: '8.8.8.8', country: 'US' } })
})

test('public IPv6 is normalized and equivalent provider response accepted', async () => {
  assert.deepEqual(await lookupDnsGeo([aaaa('2606:4700:4700:0:0:0:0:1111')], async ip => {
    assert.equal(ip, '2606:4700:4700::1111')
    return { ip: '2606:4700:4700:0:0:0:0:1111' }
  }), { status: 'resolved', ip: '2606:4700:4700::1111', info: { ip: '2606:4700:4700:0:0:0:0:1111' } })
})

test('HTTP 400, timeout and wrong provider IP are optional failures without retry or thrown DNS error', async () => {
  for (const lookup of [
    async () => { throw new Error('ip.sb lookup failed: 400') },
    async () => { throw new Error('Aborted') },
    async () => ({ ip: '1.1.1.1' }),
  ]) {
    let calls = 0
    const result = await lookupDnsGeo([a('8.8.8.8')], async () => { calls++; return lookup() })
    assert.deepEqual(result, { status: 'unavailable', ip: '8.8.8.8' })
    assert.equal(calls, 1)
  }
})
