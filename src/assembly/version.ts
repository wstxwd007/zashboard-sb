import { isSingboxVersion } from './singbox-contract'
import SingBoxLogo from '@/assets/images/sing-box.svg'
import { getRequestErrorMessage } from '@/helper/request-error'
import { activeBackend } from '@/store/setup'
import type { Backend } from '@/types'
import { computed, nextTick, ref } from 'vue'
import { core, Core, resetCore } from './backend'
import { driver } from './driver'

export const version = ref('')
export const isCoreUpdateAvailable = ref(false)
export const isUIUpdateAvailable = ref(false)
export const zashboardVersion = ref(__APP_VERSION__)
export type BackendProbe = { uuid: string; status: 'probing' | 'connected' | 'failed'; latency: number; message: string }
export const backendProbe = ref<BackendProbe>()
export const coreBrand = computed(() => ({ logo: SingBoxLogo, url: 'https://github.com/SagerNet/sing-box' }))
export const restartCore = () => driver().system.restartCore()
export const upgradeCore = (channel: 'release' | 'alpha' | 'auto') => driver().system.upgradeCore(channel)
export const upgradeUI = () => driver().system.upgradeUI()
// A fork must never automatically install upstream Zashboard or replace the core.
export const checkUIUpdate = async () => { isUIUpdateAvailable.value = false }
let generation = 0
const probeBackendVersion = async (backend: Backend, token: number) => {
  const start = Date.now()
  try {
    const result = await driver().system.fetchVersion()
    if (token !== generation || activeBackend.value?.uuid !== backend.uuid) return
    if (!isSingboxVersion(result)) throw new Error('Only sing-box Clash API is supported')
    version.value = result
    core.value = Core.Singbox
    backendProbe.value = { uuid: backend.uuid, status: 'connected', latency: Date.now() - start, message: '' }
  } catch (e) {
    if (token === generation && activeBackend.value?.uuid === backend.uuid) {
      backendProbe.value = { uuid: backend.uuid, status: 'failed', latency: 0, message: getRequestErrorMessage(e) }
    }
  }
}
let probe: Promise<void> = Promise.resolve()
export const coreReady = async () => { await nextTick(); await probe }
export const probeActiveBackend = () => {
  const backend = activeBackend.value
  const token = ++generation
  resetCore()
  version.value = ''
  backendProbe.value = backend ? { uuid: backend.uuid, status: 'probing', latency: 0, message: '' } : undefined
  probe = backend ? probeBackendVersion(backend, token) : Promise.resolve()
  return probe
}
