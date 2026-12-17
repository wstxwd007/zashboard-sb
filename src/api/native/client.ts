// Minimal independently described wire contract for API version 4.
// The pinned official v1.14.9 interface is the reference, not GPL dashboard implementation.
// Standard Protobuf/ConnectRPC handles all production serialization and transport.
import type { Message } from '@bufbuild/protobuf'
import { fileDesc, messageDesc, serviceDesc } from '@bufbuild/protobuf/codegenv2'
import type { GenMessage, GenService } from '@bufbuild/protobuf/codegenv2'
import { file_google_protobuf_empty } from '@bufbuild/protobuf/wkt'
import type { EmptySchema } from '@bufbuild/protobuf/wkt'
import { createClient } from '@connectrpc/connect'
import { createGrpcWebTransport } from '@connectrpc/connect-web'

const file = fileDesc('Ch56YXNoYm9hcmRfc2IvbmF0aXZlX2FwaTQucHJvdG8SBmRhZW1vbhobZ29vZ2xlL3Byb3RvYnVmL2VtcHR5LnByb3RvIi4KB1ZlcnNpb24SDwoHdmVyc2lvbhgBIAEoCRISCgphcGlWZXJzaW9uGAIgASgFIioKFlN1YnNjcmliZVN0YXR1c1JlcXVlc3QSEAoIaW50ZXJ2YWwYASABKAMiwwEKBlN0YXR1cxIOCgZtZW1vcnkYASABKAQSEgoKZ29yb3V0aW5lcxgCIAEoBRIVCg1jb25uZWN0aW9uc0luGAMgASgFEhYKDmNvbm5lY3Rpb25zT3V0GAQgASgFEhgKEHRyYWZmaWNBdmFpbGFibGUYBSABKAgSDgoGdXBsaW5rGAYgASgDEhAKCGRvd25saW5rGAcgASgDEhMKC3VwbGlua1RvdGFsGAggASgDEhUKDWRvd25saW5rVG90YWwYCSABKAMiLwobU3Vic2NyaWJlQ29ubmVjdGlvbnNSZXF1ZXN0EhAKCGludGVydmFsGAEgASgDIkoKEENvbm5lY3Rpb25FdmVudHMSJwoGZXZlbnRzGAEgAygLMhcuZGFlbW9uLkNvbm5lY3Rpb25FdmVudBINCgVyZXNldBgCIAEoCCKuAQoPQ29ubmVjdGlvbkV2ZW50EikKBHR5cGUYASABKA4yGy5kYWVtb24uQ29ubmVjdGlvbkV2ZW50VHlwZRIKCgJpZBgCIAEoCRImCgpjb25uZWN0aW9uGAMgASgLMhIuZGFlbW9uLkNvbm5lY3Rpb24SEwoLdXBsaW5rRGVsdGEYBCABKAMSFQoNZG93bmxpbmtEZWx0YRgFIAEoAxIQCghjbG9zZWRBdBgGIAEoAyKzAwoKQ29ubmVjdGlvbhIKCgJpZBgBIAEoCRIPCgdpbmJvdW5kGAIgASgJEhMKC2luYm91bmRUeXBlGAMgASgJEhEKCWlwVmVyc2lvbhgEIAEoBRIPCgduZXR3b3JrGAUgASgJEg4KBnNvdXJjZRgGIAEoCRITCgtkZXN0aW5hdGlvbhgHIAEoCRIOCgZkb21haW4YCCABKAkSEAoIcHJvdG9jb2wYCSABKAkSDAoEdXNlchgKIAEoCRIUCgxmcm9tT3V0Ym91bmQYCyABKAkSEQoJY3JlYXRlZEF0GAwgASgDEhAKCGNsb3NlZEF0GA0gASgDEg4KBnVwbGluaxgOIAEoAxIQCghkb3dubGluaxgPIAEoAxITCgt1cGxpbmtUb3RhbBgQIAEoAxIVCg1kb3dubGlua1RvdGFsGBEgASgDEgwKBHJ1bGUYEiABKAkSEAoIb3V0Ym91bmQYEyABKAkSFAoMb3V0Ym91bmRUeXBlGBQgASgJEhEKCWNoYWluTGlzdBgVIAMoCRIoCgtwcm9jZXNzSW5mbxgWIAEoCzITLmRhZW1vbi5Qcm9jZXNzSW5mbyJtCgtQcm9jZXNzSW5mbxIRCglwcm9jZXNzSWQYASABKA0SDgoGdXNlcklkGAIgASgFEhAKCHVzZXJOYW1lGAMgASgJEhMKC3Byb2Nlc3NQYXRoGAQgASgJEhQKDHBhY2thZ2VOYW1lcxgFIAMoCSIkChZDbG9zZUNvbm5lY3Rpb25SZXF1ZXN0EgoKAmlkGAEgASgJIiYKBkdyb3VwcxIcCgVncm91cBgBIAMoCzINLmRhZW1vbi5Hcm91cCJ8CgVHcm91cBILCgN0YWcYASABKAkSDAoEdHlwZRgCIAEoCRISCgpzZWxlY3RhYmxlGAMgASgIEhAKCHNlbGVjdGVkGAQgASgJEhAKCGlzRXhwYW5kGAUgASgIEiAKBWl0ZW1zGAYgAygLMhEuZGFlbW9uLkdyb3VwSXRlbSJRCglHcm91cEl0ZW0SCwoDdGFnGAEgASgJEgwKBHR5cGUYAiABKAkSEwoLdXJsVGVzdFRpbWUYAyABKAMSFAoMdXJsVGVzdERlbGF5GAQgASgFIjQKDE91dGJvdW5kTGlzdBIkCglvdXRib3VuZHMYASADKAsyES5kYWVtb24uR3JvdXBJdGVtIj4KFVNlbGVjdE91dGJvdW5kUmVxdWVzdBIQCghncm91cFRhZxgBIAEoCRITCgtvdXRib3VuZFRhZxgCIAEoCSIlCg5VUkxUZXN0UmVxdWVzdBITCgtvdXRib3VuZFRhZxgBIAEoCSI4Cg9DbGFzaE1vZGVTdGF0dXMSEAoIbW9kZUxpc3QYASADKAkSEwoLY3VycmVudE1vZGUYAiABKAkiGQoJQ2xhc2hNb2RlEgwKBG1vZGUYAyABKAkieAoDTG9nEiUKCG1lc3NhZ2VzGAEgAygLMhMuZGFlbW9uLkxvZy5NZXNzYWdlEg0KBXJlc2V0GAIgASgIGjsKB01lc3NhZ2USHwoFbGV2ZWwYASABKA4yEC5kYWVtb24uTG9nTGV2ZWwSDwoHbWVzc2FnZRgCIAEoCSppChNDb25uZWN0aW9uRXZlbnRUeXBlEhgKFENPTk5FQ1RJT05fRVZFTlRfTkVXEAASGwoXQ09OTkVDVElPTl9FVkVOVF9VUERBVEUQARIbChdDT05ORUNUSU9OX0VWRU5UX0NMT1NFRBACKlUKCExvZ0xldmVsEgkKBVBBTklDEAASCQoFRkFUQUwQARIJCgVFUlJPUhACEggKBFdBUk4QAxIICgRJTkZPEAQSCQoFREVCVUcQBRIJCgVUUkFDRRAGMogHCg5TdGFydGVkU2VydmljZRI3CgpHZXRWZXJzaW9uEhYuZ29vZ2xlLnByb3RvYnVmLkVtcHR5Gg8uZGFlbW9uLlZlcnNpb24wABJDCg9TdWJzY3JpYmVTdGF0dXMSHi5kYWVtb24uU3Vic2NyaWJlU3RhdHVzUmVxdWVzdBoOLmRhZW1vbi5TdGF0dXMwARJXChRTdWJzY3JpYmVDb25uZWN0aW9ucxIjLmRhZW1vbi5TdWJzY3JpYmVDb25uZWN0aW9uc1JlcXVlc3QaGC5kYWVtb24uQ29ubmVjdGlvbkV2ZW50czABEksKD0Nsb3NlQ29ubmVjdGlvbhIeLmRhZW1vbi5DbG9zZUNvbm5lY3Rpb25SZXF1ZXN0GhYuZ29vZ2xlLnByb3RvYnVmLkVtcHR5MAASRwoTQ2xvc2VBbGxDb25uZWN0aW9ucxIWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eRoWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eTAAEjsKD1N1YnNjcmliZUdyb3VwcxIWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eRoOLmRhZW1vbi5Hcm91cHMwARJEChJTdWJzY3JpYmVPdXRib3VuZHMSFi5nb29nbGUucHJvdG9idWYuRW1wdHkaFC5kYWVtb24uT3V0Ym91bmRMaXN0MAESSQoOU2VsZWN0T3V0Ym91bmQSHS5kYWVtb24uU2VsZWN0T3V0Ym91bmRSZXF1ZXN0GhYuZ29vZ2xlLnByb3RvYnVmLkVtcHR5MAASOwoHVVJMVGVzdBIWLmRhZW1vbi5VUkxUZXN0UmVxdWVzdBoWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eTAAEkcKEkdldENsYXNoTW9kZVN0YXR1cxIWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eRoXLmRhZW1vbi5DbGFzaE1vZGVTdGF0dXMwABJBChJTdWJzY3JpYmVDbGFzaE1vZGUSFi5nb29nbGUucHJvdG9idWYuRW1wdHkaES5kYWVtb24uQ2xhc2hNb2RlMAESOwoMU2V0Q2xhc2hNb2RlEhEuZGFlbW9uLkNsYXNoTW9kZRoWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eTAAEjUKDFN1YnNjcmliZUxvZxIWLmdvb2dsZS5wcm90b2J1Zi5FbXB0eRoLLmRhZW1vbi5Mb2cwAWIGcHJvdG8z', [file_google_protobuf_empty])

type Version = Message<'daemon.Version'> & { version: string; apiVersion: number }
export type NativeStatus = Message<'daemon.Status'> & {
  memory: bigint; goroutines: number; connectionsIn: number; connectionsOut: number
  trafficAvailable: boolean; uplink: bigint; downlink: bigint
  uplinkTotal: bigint; downlinkTotal: bigint
}
export type ProcessInfo = Message<'daemon.ProcessInfo'> & {
  processId: number; userId: number; userName: string; processPath: string; packageNames: string[]
}
export type NativeWireConnection = Message<'daemon.Connection'> & {
  id: string; inbound: string; inboundType: string; ipVersion: number
  network: string; source: string; destination: string; domain: string; protocol: string
  user: string; fromOutbound: string; createdAt: bigint; closedAt: bigint
  uplink: bigint; downlink: bigint; uplinkTotal: bigint; downlinkTotal: bigint
  rule: string; outbound: string; outboundType: string; chainList: string[]
  processInfo?: ProcessInfo
}
export type WireEvent = Message<'daemon.ConnectionEvent'> & {
  type: 0 | 1 | 2; id: string; connection?: NativeWireConnection
  uplinkDelta: bigint; downlinkDelta: bigint; closedAt: bigint
}
export type WireEvents = Message<'daemon.ConnectionEvents'> & { events: WireEvent[]; reset: boolean }
export type GroupItem = Message<'daemon.GroupItem'> & {
  tag: string; type: string; urlTestTime: bigint; urlTestDelay: number
}
export type NativeGroup = Message<'daemon.Group'> & {
  tag: string; type: string; selectable: boolean; selected: string; isExpand: boolean; items: GroupItem[]
}
type Groups = Message<'daemon.Groups'> & { group: NativeGroup[] }
type Outbounds = Message<'daemon.OutboundList'> & { outbounds: GroupItem[] }
type Mode = Message<'daemon.ClashMode'> & { mode: string }
type ModeStatus = Message<'daemon.ClashModeStatus'> & { modeList: string[]; currentMode: string }
type LogEntry = Message<'daemon.Log.Message'> & { level: number; message: string }
type NativeLog = Message<'daemon.Log'> & { messages: LogEntry[]; reset: boolean }
const versionSchema: GenMessage<Version> = messageDesc(file, 0)
const statusRequest: GenMessage<Message<'daemon.SubscribeStatusRequest'> & { interval: bigint }> = messageDesc(file, 1)
const statusSchema: GenMessage<NativeStatus> = messageDesc(file, 2)
const connectionsRequest: GenMessage<Message<'daemon.SubscribeConnectionsRequest'> & { interval: bigint }> = messageDesc(file, 3)
const connectionsSchema: GenMessage<WireEvents> = messageDesc(file, 4)
const closeRequest: GenMessage<Message<'daemon.CloseConnectionRequest'> & { id: string }> = messageDesc(file, 8)
const groupsSchema: GenMessage<Groups> = messageDesc(file, 9)
const outboundsSchema: GenMessage<Outbounds> = messageDesc(file, 12)
const selectRequest: GenMessage<Message<'daemon.SelectOutboundRequest'> & { groupTag: string; outboundTag: string }> = messageDesc(file, 13)
const urlTestRequest: GenMessage<Message<'daemon.URLTestRequest'> & { outboundTag: string }> = messageDesc(file, 14)
const modeStatusSchema: GenMessage<ModeStatus> = messageDesc(file, 15)
const modeSchema: GenMessage<Mode> = messageDesc(file, 16)
const logSchema: GenMessage<NativeLog> = messageDesc(file, 17)

const service: GenService<{
  getVersion: { methodKind: 'unary'; input: typeof EmptySchema; output: typeof versionSchema }
  subscribeStatus: { methodKind: 'server_streaming'; input: typeof statusRequest; output: typeof statusSchema }
  subscribeConnections: { methodKind: 'server_streaming'; input: typeof connectionsRequest; output: typeof connectionsSchema }
  closeConnection: { methodKind: 'unary'; input: typeof closeRequest; output: typeof EmptySchema }
  closeAllConnections: { methodKind: 'unary'; input: typeof EmptySchema; output: typeof EmptySchema }
  subscribeGroups: { methodKind: 'server_streaming'; input: typeof EmptySchema; output: typeof groupsSchema }
  subscribeOutbounds: { methodKind: 'server_streaming'; input: typeof EmptySchema; output: typeof outboundsSchema }
  selectOutbound: { methodKind: 'unary'; input: typeof selectRequest; output: typeof EmptySchema }
  urlTest: { methodKind: 'unary'; input: typeof urlTestRequest; output: typeof EmptySchema }
  getClashModeStatus: { methodKind: 'unary'; input: typeof EmptySchema; output: typeof modeStatusSchema }
  subscribeClashMode: { methodKind: 'server_streaming'; input: typeof EmptySchema; output: typeof modeSchema }
  setClashMode: { methodKind: 'unary'; input: typeof modeSchema; output: typeof EmptySchema }
  subscribeLog: { methodKind: 'server_streaming'; input: typeof EmptySchema; output: typeof logSchema }
}> = serviceDesc(file, 0)

export const NATIVE_API_VERSION = 4

export function normalizeNativeEndpoint(endpoint: string): string {
  const url = new URL(endpoint)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid Native API endpoint')
  }
  if (/\/(dashboard|ui)\/?$/.test(url.pathname)) throw new Error('Use the Native API base URL')
  return url.href.replace(/\/+$/, '')
}

function intervalNs(ms: number) {
  if (!Number.isSafeInteger(ms) || ms < 250 || ms > 60000) throw new Error('Invalid Native interval')
  return BigInt(ms) * 1000000n
}

export function createNativeClient(endpoint: string, secret: string) {
  const baseUrl = normalizeNativeEndpoint(endpoint)
  const controller = new AbortController()
  let verified = false
  const rpc = createClient(service, createGrpcWebTransport({
    baseUrl,
    // Never forward the API token through redirects or ambient browser cookies.
    fetch: (input, init) => globalThis.fetch(input, {
      ...init, redirect: 'error', credentials: 'omit', cache: 'no-store',
    }),
    interceptors: [next => request => {
      if (secret) request.header.set('Authorization', 'Bearer ' + secret)
      return next(request)
    }],
  }))
  const combine = (signal?: AbortSignal) =>
    signal ? AbortSignal.any([controller.signal, signal]) : controller.signal
  const assertVerified = () => {
    controller.signal.throwIfAborted()
    if (!verified) throw new Error('Native API version not verified')
  }
  const unary = (signal?: AbortSignal) => {
    assertVerified()
    return { signal: combine(signal), timeoutMs: 10000 }
  }
  const stream = (signal: AbortSignal) => {
    assertVerified()
    return { signal: combine(signal) }
  }
  return {
    async verify(signal?: AbortSignal) {
      controller.signal.throwIfAborted()
      verified = false
      const result = await rpc.getVersion({}, { signal: combine(signal), timeoutMs: 10000 })
      if (result.apiVersion !== NATIVE_API_VERSION) throw new Error('Unsupported Native API version: ' + result.apiVersion)
      if (!result.version) throw new Error('Missing Native core version')
      controller.signal.throwIfAborted()
      verified = true
      return result
    },
    status: (signal: AbortSignal, interval = 1000) => rpc.subscribeStatus({ interval: intervalNs(interval) }, stream(signal)),
    connections: (signal: AbortSignal, interval = 1000) => rpc.subscribeConnections({ interval: intervalNs(interval) }, stream(signal)),
    groups: (signal: AbortSignal) => rpc.subscribeGroups({}, stream(signal)),
    outbounds: (signal: AbortSignal) => rpc.subscribeOutbounds({}, stream(signal)),
    logs: (signal: AbortSignal) => rpc.subscribeLog({}, stream(signal)),
    mode: (signal?: AbortSignal) => rpc.getClashModeStatus({}, unary(signal)),
    modes: (signal: AbortSignal) => rpc.subscribeClashMode({}, stream(signal)),
    select: (groupTag: string, outboundTag: string, signal?: AbortSignal) =>
      rpc.selectOutbound({ groupTag, outboundTag }, unary(signal)),
    urlTest: (outboundTag: string, signal?: AbortSignal) => rpc.urlTest({ outboundTag }, unary(signal)),
    setMode: (mode: string, signal?: AbortSignal) => rpc.setClashMode({ mode }, unary(signal)),
    closeConnection: (id: string, signal?: AbortSignal) => rpc.closeConnection({ id }, unary(signal)),
    closeAllConnections: (signal?: AbortSignal) => rpc.closeAllConnections({}, unary(signal)),
    dispose() { verified = false; controller.abort() },
  }
}
