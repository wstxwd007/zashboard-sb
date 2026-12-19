import { runNativeStream } from './native-stream'
import { createNativeBatch } from './native-batch'
import type { createNativeClient, GroupItem, NativeGroup } from '@/api/native/client'
import { ref } from 'vue'
import { nativeProxyView } from './native-proxy-view'
import type { ProxiesPayload } from './types'

type Client = ReturnType<typeof createNativeClient>
export const nativeProxiesState = ref<'idle' | 'connecting' | 'retrying' | 'connected' | 'failed'>('idle')
let source: ReturnType<typeof createNativeProxies> | undefined

function createNativeProxies(client: Client, changed: () => void) {
  const controller = new AbortController()
  let groups: NativeGroup[] | undefined
  let outbounds: GroupItem[] | undefined
  let failed = false
  let resolveReady: () => void = () => {}
  const ready = new Promise<void>(resolve => { resolveReady = resolve })
  const tests = createNativeBatch((name, signal) => client.urlTest(name, signal))
  function handleDisconnect(retry: boolean) {
    if (controller.signal.aborted) return
    tests.cancel()
    if (retry) {
      nativeProxiesState.value = 'retrying'
      return
    }
    failed = true
    controller.abort()
    resolveReady()
    nativeProxiesState.value = 'failed'
  }
  function publish() {
    if (controller.signal.aborted || !groups || !outbounds) return
    resolveReady()
    nativeProxiesState.value = 'connected'
    changed()
  }
  void runNativeStream('groups', {
    signal: controller.signal,
    open: signal => client.groups(signal),
    receive(batch) { groups = batch.group; publish() },
    interrupted(retry) { groups = undefined; handleDisconnect(retry) },
  })
  void runNativeStream('outbounds', {
    signal: controller.signal,
    open: signal => client.outbounds(signal),
    receive(batch) {
      outbounds = batch.outbounds
      tests.update(outbounds)
      publish()
    },
    interrupted(retry) { outbounds = undefined; handleDisconnect(retry) },
  })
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
    testing: tests.busy,
    testAll(progress: (done: number, total: number) => void) {
      if (controller.signal.aborted || !groups || !outbounds) throw new Error('Native proxy state unavailable')
      return tests.run(groups, progress)
    },
    async requestTest(name: string) {
      if (tests.busy()) throw new Error('Native URLTest in progress')
      if (failed || controller.signal.aborted || !groups || !outbounds) throw new Error('Native proxy state unavailable')
      if (!groups.some(group => group.tag === name) && !outbounds.some(item => item.tag === name)) throw new Error('Unknown Native outbound')
      await client.urlTest(name, controller.signal)
    },
    close() {
      tests.cancel()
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
