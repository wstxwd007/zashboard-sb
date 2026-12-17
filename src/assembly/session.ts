import { activeBackend } from '@/store/setup'
import { watch } from 'vue'
import { core, Core } from './backend'
import { fetchConfigs, configs, defaultConfig } from './config'
import { initConnections, stopConnections } from './connections'
import { initLogs, stopLogs } from './logs'
import { initSatistic, stopSatistic } from './overview'
import { dashboardLatencyResults, refreshProxiesAutomatically, resetAutomaticProxyRefresh, proxyMap, proxyGroupList, proxyProviederList } from './proxies'
import { fetchRules, rules, ruleProviderList } from './rules'
import { probeActiveBackend, version } from './version'
import { prepareNativeMetrics, stopNativeMetrics, nativeProxyClient } from './driver/native-metrics'
import { startNativeProxies, stopNativeProxies } from './driver/native-proxies'
import { fetchProxies } from './proxies'
let generation = 0
export const startBackendSession = async () => {
  const token = ++generation
  dashboardLatencyResults.reset()
  resetAutomaticProxyRefresh()
  stopConnections(); stopLogs(); stopSatistic(); stopNativeProxies(); stopNativeMetrics()
  configs.value = { ...defaultConfig }; proxyMap.value = {}; proxyGroupList.value = []; proxyProviederList.value = []
  rules.value = []; ruleProviderList.value = []
  await probeActiveBackend()
  if (token !== generation || !activeBackend.value || core.value !== Core.Singbox) return
  const backend = activeBackend.value
  const ready = await prepareNativeMetrics(backend, version.value)
  if (token !== generation || activeBackend.value !== backend || !ready) return
  void fetchConfigs().catch(() => {})
  if (backend.type === 'clash') void fetchRules().catch(() => {})
  const proxyClient = nativeProxyClient()
  if (proxyClient) startNativeProxies(proxyClient, () => { if (token === generation) void fetchProxies().catch(() => {}) })
  else void refreshProxiesAutomatically().catch(() => {})
  initConnections(); initSatistic(); initLogs()
}
watch(activeBackend, startBackendSession, { immediate: true })
