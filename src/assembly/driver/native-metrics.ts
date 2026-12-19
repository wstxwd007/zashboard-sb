import { createNativeClient, type NativeStatus } from '@/api/native/client'
import { verifyNativeStartup } from './native-startup'
import { runNativeStream } from './native-stream'
import { ref, shallowRef } from 'vue'
import type { Backend } from '@/types'
import { getUrlFromBackend } from '@/helper/utils'
import { createSharedStatus } from './shared-status'
import type { MetricsDriver, Stream, TrafficSample, MemorySample } from './types'

type Client = ReturnType<typeof createNativeClient>
type State = 'idle' | 'connecting' | 'retrying' | 'connected' | 'fallback' | 'failed'
export const nativeMetricsState = ref<State>('idle')

// Existing charts use numbers. Keep the protobuf counters exact until this display boundary.
function displayNumber(value: bigint) {
  return Number(value < 0n ? 0n : value)
}

export function createNativeMetrics(client: Client, onState: (state: State) => void, ownsTotals = false) {
  const shared = createSharedStatus<NativeStatus>(async (signal, emit) => {
    await runNativeStream('status', {
      signal,
      heartbeat: true,
      open: attempt => client.status(attempt),
      receive(sample) {
        if (!sample.trafficAvailable) throw new Error('Native traffic statistics unavailable')
        onState('connected')
        emit(sample)
      },
      interrupted: retry => onState(retry ? 'retrying' : 'failed'),
    })
  }, () => onState('failed'))

  function map<T>(convert: (sample: NativeStatus) => T): Stream<T> {
    const data = shallowRef<T>()
    const close = shared.subscribe(sample => { data.value = convert(sample) })
    return { data, close }
  }
  const metrics: MetricsDriver = {
    traffic: () => map<TrafficSample>(sample => ({
      up: displayNumber(sample.uplink),
      down: displayNumber(sample.downlink),
      ...(ownsTotals ? { upTotal: displayNumber(sample.uplinkTotal), downTotal: displayNumber(sample.downlinkTotal) } : {}),
    })),
    memory: () => map<MemorySample>(sample => ({ inuse: displayNumber(sample.memory) })),
  }
  return {
    metrics,
    dispose() {
      client.dispose()
      return shared.dispose()
    },
  }
}

let generation = 0
let client: Client | undefined
let source: ReturnType<typeof createNativeMetrics> | undefined
let connectionClient: Client | undefined
let logClient: Client | undefined
let proxyClient: Client | undefined

export function stopNativeMetrics() {
  generation++
  client?.dispose()
  client = undefined
  connectionClient = undefined
  logClient = undefined
  proxyClient = undefined
  void source?.dispose()
  source = undefined
  nativeMetricsState.value = 'idle'
}

export async function prepareNativeMetrics(backend: Backend, clashVersion: string) {
  stopNativeMetrics()
  const nativeOnly = backend.type === 'native'
  const config = nativeOnly ? { endpoint: getUrlFromBackend(backend), secret: backend.password, paired: true, connections: true, logs: true, proxies: true } : backend.nativeMetrics
  if (!config) return true
  const token = generation
  nativeMetricsState.value = 'connecting'
  try {
    if (config.paired !== true || !config.endpoint.trim()) throw new Error('Native pairing not confirmed')
    const next = createNativeClient(config.endpoint, config.secret)
    client = next
    const version = await verifyNativeStartup(() => next.verify(), () => token === generation)
    if (token !== generation) return false
    const normalize = (value: string) => value.trim().replace(/^sing-box\s+/i, '').replace(/^v/, '')
    if (normalize(version.version) !== normalize(clashVersion)) throw new Error('Native and Clash core versions differ')
    // Matching versions do not prove identity; the operator must explicitly attest pairing.
    source = createNativeMetrics(next, state => {
      if (token === generation) nativeMetricsState.value = state
    }, config.connections === true)
    if (config.connections === true) connectionClient = next
    if (config.logs === true) logClient = next
    if (config.proxies === true) proxyClient = next
    return true
  } catch {
    if (token !== generation) return false
    client?.dispose()
    client = undefined
    nativeMetricsState.value = nativeOnly ? 'failed' : 'fallback'
    return !nativeOnly
  }
}

export const nativeMetrics = () => source?.metrics

export const nativeConnectionClient = () => connectionClient

export const nativeLogClient = () => logClient

export const nativeProxyClient = () => proxyClient

export const nativeModeClient = () => client && source ? client : undefined
