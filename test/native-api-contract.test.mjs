import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeVarint, frame, decodeVersion, decodeStatus, nativeBase, probeNative } from './native-api/protocol.mjs'

const string = new TextEncoder()
const concat = (...parts) => Uint8Array.from(parts.flatMap(part => Array.from(part)))
const vmsg = concat([10, 6], string.encode('1.14.9'), [16, 1])
const smsg = concat([8], encodeVarint(9007199254740993n), [16, 25, 24, 4, 32, 6, 40, 1, 48, 5, 56, 7, 64, 9, 72, 10])
const trailer = frame(string.encode('grpc-status: 0\r\n'), 128)
const response = (...frames) => new Response(new ReadableStream({
  start(controller) {
    for (const bytes of frames) {
      // Force arbitrary boundaries, including within a length prefix.
      controller.enqueue(bytes.subarray(0, 2))
      controller.enqueue(bytes.subarray(2))
    }
    controller.close()
  },
}), { headers: { 'content-type': 'application/grpc-web+proto' } })

test('native protocol fields preserve 64-bit counters exactly', () => {
  assert.deepEqual(decodeVersion(vmsg), { version: '1.14.9', apiVersion: 1 })
  assert.equal(decodeStatus(smsg).memory, '9007199254740993')
  assert.equal(decodeStatus(smsg).connectionsOut, 6)
  assert.equal(decodeStatus(smsg).downlinkTotal, '10')
  assert.throws(() => decodeStatus(Uint8Array.of(8, 128)), /Truncated/)
  assert.throws(() => decodeVersion(Uint8Array.of(10, 255)), /Truncated/)
  assert.throws(() => encodeVarint(-1), /Invalid/)
})

test('native probe calls only explicit read RPCs, and cancels after bounded samples', async () => {
  const calls = []
  const report = await probeNative({
    base: 'http://127.0.0.1:9091/', secret: 'test-only', samples: 2,
    fetchImpl: async (url, options) => {
      calls.push(url)
      assert.equal(options.headers.authorization, 'Bearer test-only')
      assert.equal(options.redirect, 'error')
      assert.equal(options.credentials, 'omit')
      if (calls.length === 1) {
        assert.deepEqual([...options.body], [0, 0, 0, 0, 0])
        return response(frame(vmsg), trailer)
      }
      assert.deepEqual(options.body, frame(concat([8], encodeVarint(1000000000n))))
      return response(frame(smsg), frame(smsg), frame(smsg), trailer)
    },
  })
  assert.deepEqual(calls, ['http://127.0.0.1:9091/daemon.StartedService/GetVersion', 'http://127.0.0.1:9091/daemon.StartedService/SubscribeStatus'])
  assert.equal(report.status.length, 2)
  assert.equal(report.cancelledAfterSamples, true)
  assert.equal(JSON.stringify(report).includes('test-only'), false)
})

test('native probe rejects missing trailers, auth errors, wrong endpoints and malformed frames', async () => {
  const options = { base: 'http://127.0.0.1:9091' }
  await assert.rejects(probeNative({ ...options, fetchImpl: async () => response(frame(vmsg)) }), /gRPC status/)
  await assert.rejects(probeNative({ ...options, fetchImpl: async () => new Response('', { status: 401 }) }), /HTTP 401/)
  await assert.rejects(probeNative({ ...options, fetchImpl: async () => response(frame(string.encode('grpc-status: 16\r\n'), 128)) }), /gRPC status 16/)
  await assert.rejects(probeNative({ ...options, fetchImpl: async () => response(frame(vmsg, 1), trailer) }), /Compressed/)
  await assert.rejects(probeNative({ ...options, fetchImpl: async () => new Response('<html>') }), /gRPC-Web/)
  for (const url of ['http://user:secret@127.0.0.1:9091', 'file:///tmp/foo', 'http://127.0.0.1:9091/dashboard/', 'http://127.0.0.1:9091/?token=x']) assert.throws(() => nativeBase(url))
})

test('bounded sample count cancels an otherwise live status stream', async () => {
  let cancelled = false
  const report = await probeNative({
    base: 'http://127.0.0.1:9091', samples: 1,
    fetchImpl: async url => url.endsWith('/GetVersion') ? response(frame(vmsg), trailer) : new Response(new ReadableStream({
      start(controller) { controller.enqueue(frame(smsg)) },
      cancel() { cancelled = true },
    }), { headers: { 'content-type': 'application/grpc-web+proto' } }),
  })
  assert.equal(report.status.length, 1)
  assert.equal(cancelled, true)
})
