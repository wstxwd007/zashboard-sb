import type { createNativeClient, GroupItem, NativeGroup } from '@/api/native/client'
import { ref } from 'vue'
import { nativeProxyView } from './native-proxy-view'
import type { ProxiesPayload } from './types'

type Client = ReturnType<typeof createNativeClient>
export const nativeProxiesState = ref<'idle' | 'connecting' | 'connected' | 'failed'>('idle')
let source: ReturnType<typeof createNativeProxies> | undefined

function createNativeProxies(client: Client, changed: () => void) {
  const controller = new AbortController()
  let groups: NativeGroup[] | undefined
  let outbounds: GroupItem[] | undefined
  let failed = false
  let resolveReady: () => void = () => {}
  const ready = new Promise<void>(resolve => { resolveReady = resolve })
  const timeout = setTimeout(() => fail(), 10000)
  function fail() {
    if (controller.signal.aborted) return
    failed = true
    controller.abort()
    clearTimeout(timeout)
    resolveReady()
    nativeProxiesState.value = 'failed'
  }
  function publish() {
    if (controller.signal.aborted || !groups || !outbounds) return
    clearTimeout(timeout)
    resolveReady()
    nativeProxiesState.value = 'connected'
    changed()
  }
  async function run<T>(stream: AsyncIterable<T>, update: (batch: T) => void) {
    try {
      for await (const batch of stream) {
        if (controller.signal.aborted) return
        update(batch)
        publish()
      }
      fail()
    } catch { fail() }
  }
  void run(client.groups(controller.signal), batch => { groups = batch.group })
  void run(client.outbounds(controller.signal), batch => { outbounds = batch.outbounds })
  return {
    async fetch(): Promise<ProxiesPayload> {
      await ready
      if (failed || controller.signal.aborted || !groups || !outbounds) throw new Error('Native proxy state unavailable')
      return { proxies: nativeProxyView(groups, outbounds), providers: [] }
    },
    async select(group: string, name: string) {
      if (failed || controller.signal.aborted || !groups || !outbounds) throw new Error('Native proxy state unavailable')
      const selected = groups.find(item => item.tag === group)
      if (!selected?.selectable || !selected.items.some(item => item.tag === name)) throw new Error('Unsupported Native selection')
      await client.select(group, name, controller.signal)
    },
    async requestTest(name: string) {
      if (failed || controller.signal.aborted || !groups || !outbounds) throw new Error('Native proxy state unavailable')
      if (!groups.some(group => group.tag === name) && !outbounds.some(item => item.tag === name)) throw new Error('Unknown Native outbound')
      await client.urlTest(name, controller.signal)
    },
    close() {
      clearTimeout(timeout)
      controller.abort()
      resolveReady()
    },
  }
}
export function stopNativeProxies() {
  source?.close()
  source = undefined
  nativeProxiesState.value = 'idle'
}
export function startNativeProxies(client: Client, changed: () => void) {
  stopNativeProxies()
  nativeProxiesState.value = 'connecting'
  source = createNativeProxies(client, changed)
}
export const nativeProxies = () => source
