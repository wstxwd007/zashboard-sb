// Development-only interoperability probe. NOT a production gRPC implementation.
// Wire fields verified against sing-box v1.14.9 daemon/started_service.proto.
// Production Native driver should use the standard Protobuf / ConnectRPC libraries.
const MAX_FRAME = 1024 * 1024
const MAX_RESPONSE = 4 * MAX_FRAME
const decoder = new TextDecoder('utf-8', { fatal: true })

export function encodeVarint(value) {
  let n = BigInt(value)
  if (n < 0n || n > 0xffffffffffffffffn) throw new Error('Invalid unsigned varint')
  const out = []
  do {
    out.push(Number(n & 127n) | (n > 127n ? 128 : 0))
    n >>= 7n
  } while (n)
  return Uint8Array.from(out)
}

export function frame(payload, flags = 0) {
  if (payload.length > MAX_FRAME) throw new Error('Frame too large')
  const out = new Uint8Array(payload.length + 5)
  out[0] = flags
  new DataView(out.buffer).setUint32(1, payload.length)
  out.set(payload, 5)
  return out
}

function join(a, b) {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

export function readFields(bytes) {
  const fields = new Map()
  let pos = 0
  const varint = () => {
    let value = 0n
    for (let i = 0; i < 10; i++) {
      if (pos >= bytes.length) throw new Error('Truncated protobuf varint')
      const byte = bytes[pos++]
      if (i === 9 && byte > 1) throw new Error('Protobuf varint overflow')
      value |= BigInt(byte & 127) << BigInt(i * 7)
      if (!(byte & 128)) return value
    }
    throw new Error('Invalid protobuf varint')
  }
  while (pos < bytes.length) {
    const key = varint()
    const field = Number(key >> 3n)
    const wire = Number(key & 7n)
    if (!field || field > 536870911) throw new Error('Invalid protobuf field')
    let value
    if (wire === 0) {
      value = varint()
    } else if (wire === 2 || wire === 1 || wire === 5) {
      const size = wire === 2 ? Number(varint()) : wire === 1 ? 8 : 4
      if (!Number.isSafeInteger(size) || size < 0 || size > bytes.length - pos) throw new Error('Truncated protobuf field')
      value = bytes.subarray(pos, pos + size)
      pos += size
    } else {
      throw new Error('Unsupported protobuf wire type in probe')
    }
    fields.set(field, { wire, value })
  }
  return fields
}

const uint = (fields, number) => {
  const field = fields.get(number)
  if (!field) return 0n
  if (field.wire !== 0) throw new Error('Invalid numeric protobuf field')
  return field.value
}

const text = (fields, number) => {
  const field = fields.get(number)
  if (!field) return ''
  if (field.wire !== 2) throw new Error('Invalid string protobuf field')
  return decoder.decode(field.value)
}

export function decodeVersion(bytes) {
  const fields = readFields(bytes)
  const version = text(fields, 1)
  if (!/^(?:sing-box\s+)?v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/i.test(version)) throw new Error('Unexpected native version response')
  return { version, apiVersion: Number(BigInt.asIntN(32, uint(fields, 2))) }
}

export function decodeStatus(bytes) {
  const fields = readFields(bytes)
  const signed64 = number => BigInt.asIntN(64, uint(fields, number)).toString()
  const signed32 = number => Number(BigInt.asIntN(32, uint(fields, number)))
  return {
    memory: uint(fields, 1).toString(),
    goroutines: signed32(2),
    connectionsIn: signed32(3),
    connectionsOut: signed32(4),
    trafficAvailable: uint(fields, 5) !== 0n,
    uplink: signed64(6),
    downlink: signed64(7),
    uplinkTotal: signed64(8),
    downlinkTotal: signed64(9),
  }
}

export function nativeBase(value) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTP(S) API base URL without credentials, query or fragment')
  }
  if (/\/(?:dashboard|ui)\/?$/.test(url.pathname)) throw new Error('Use the API base URL, not the dashboard page')
  return url.href.replace(/\/+$/, '')
}

function checkGrpcStatus(value) {
  if (value === null || !/^\d+$/.test(value)) throw new Error('Missing or invalid gRPC status')
  if (Number(value) !== 0) throw new Error(`gRPC status ${value}`)
}

async function* rpc(base, secret, method, payload, signal, fetchImpl) {
  // No RPC names derived from user input; only the two read-only calls below.
  const headers = { 'content-type': 'application/grpc-web+proto', 'x-grpc-web': '1', accept: 'application/grpc-web+proto' }
  if (secret) headers.authorization = `Bearer ${secret}`
  const response = await fetchImpl(`${nativeBase(base)}/daemon.StartedService/${method}`, {
    method: 'POST', headers, body: frame(payload), signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  if (!/^application\/grpc-web(?:\+proto)?(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
    throw new Error('Not a binary gRPC-Web response')
  }
  const headerStatus = response.headers.get('grpc-status')
  if (headerStatus !== null) checkGrpcStatus(headerStatus)
  const reader = response.body?.getReader()
  if (!reader) {
    checkGrpcStatus(headerStatus)
    return
  }
  let pending = new Uint8Array()
  let total = 0
  let trailer = false
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.length
      if (total > MAX_RESPONSE) throw new Error('Probe response limit exceeded')
      pending = join(pending, value)
      while (pending.length >= 5) {
        const flags = pending[0]
        const length = new DataView(pending.buffer, pending.byteOffset, pending.byteLength).getUint32(1)
        if (length > MAX_FRAME) throw new Error('gRPC-Web frame exceeds probe limit')
        if (pending.length < length + 5) break
        const body = pending.subarray(5, 5 + length)
        pending = pending.subarray(5 + length)
        if (trailer) throw new Error('Unexpected frame after trailers')
        if (flags === 0x80) {
          const lines = decoder.decode(body).split(/\r?\n/)
          const status = lines.filter(line => /^grpc-status\s*:/i.test(line))
          if (status.length !== 1) throw new Error('Missing or duplicate gRPC trailer status')
          checkGrpcStatus(status[0].split(':')[1].trim())
          trailer = true
        } else if (flags === 0) {
          yield body
        } else {
          throw new Error('Compressed or unknown gRPC-Web frame; use production client to investigate')
        }
      }
    }
    if (pending.length) throw new Error('Truncated gRPC-Web response')
    if (!trailer) checkGrpcStatus(headerStatus)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function probeNative({ base, secret = '', samples = 3, signal, fetchImpl = globalThis.fetch }) {
  if (!Number.isInteger(samples) || samples < 1 || samples > 10) throw new Error('Sample count must be 1–10')
  const controller = new AbortController()
  const cancel = () => controller.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  const timeout = setTimeout(cancel, 15000)
  try {
    let version
    for await (const body of rpc(base, secret, 'GetVersion', new Uint8Array(), controller.signal, fetchImpl)) {
      if (version) throw new Error('Multiple unary version responses')
      version = decodeVersion(body)
    }
    if (!version) throw new Error('No native version message received')
    const interval = join(Uint8Array.of(8), encodeVarint(1000000000n))
    const status = []
    // An intentionally bounded sample; cancel rather than leaving a long-lived subscription.
    for await (const body of rpc(base, secret, 'SubscribeStatus', interval, controller.signal, fetchImpl)) {
      status.push(decodeStatus(body))
      if (status.length === samples) break
    }
    if (status.length !== samples) throw new Error('Native status stream ended before requested sample count')
    return { version, status, cancelledAfterSamples: true }
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', cancel)
    controller.abort()
  }
}
