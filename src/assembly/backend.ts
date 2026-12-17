import { supportsSingboxCapability } from './singbox-contract'
import { activeBackend } from '@/store/setup'
import { ref } from 'vue'

export enum Core { Singbox = 'singbox', Unknown = 'unknown' }
export const core = ref<Core>(Core.Unknown)
export const nativeModeAvailable = ref(false)
export const resetCore = () => { core.value = Core.Unknown; nativeModeAvailable.value = false }

export type Cap =
  | 'coreUpgrade'
  | 'coreRestart'
  | 'dashboardUpgrade'
  | 'reloadConfigs'
  | 'updateConfigs'
  | 'updateGeoDatabase'
  | 'syncSettings'
  | 'independentLatency'
  | 'coreUpdateCheck'
  | 'configPatch'
  | 'modeChange'
  | 'traceLogLevel'
  | 'silentLogLevel'
  | 'runtimeStats'
  | 'latencyTest'
  | 'proxyProviderUpdate'
  | 'proxyProviderHealthCheck'
  | 'ruleProviders'
  | 'flushDNSCache'
  | 'flushFakeIP'
  | 'dnsQuery'
  | 'connectionsClose'
  | 'connectionsFilterClose'
  | 'customTestUrl'
  | 'nodeLatencyTest'
  | 'metricsHistory'
  | 'backendEvents'
  | 'flows'
  | 'dnsCache'
  | 'dnsLog'
  | 'dnsRules'
  | 'routingTrace'
  | 'datapath'
  | 'runtimeSettings'
  | 'geodataSettings'
  | 'configSources'
  | 'configCreate'
  | 'configEdit'
  | 'entryManage'
  | 'groupConfigPatch'
  | 'lifecycleControl'

export const can = (cap: Cap) => {
  if (!activeBackend.value || core.value !== Core.Singbox) return false
  if (activeBackend.value.type === 'native') {
    if (cap === 'modeChange') return nativeModeAvailable.value
    return ['traceLogLevel', 'silentLogLevel', 'latencyTest', 'nodeLatencyTest', 'connectionsClose'].includes(cap)
  }
  return supportsSingboxCapability(cap)
}
