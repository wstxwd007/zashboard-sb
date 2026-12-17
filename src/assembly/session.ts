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
  void fetchConfigs().catch(() => {})
  void fetchRules().catch(() => {})
  await prepareNativeMetrics(activeBackend.value, version.value)
  if (token !== generation) return
  const proxyClient = nativeProxyClient()
  if (proxyClient) startNativeProxies(proxyClient, () => { if (token === generation) void fetchProxies().catch(() => {}) })
  else void refreshProxiesAutomatically().catch(() => {})
  initConnections(); initSatistic(); initLogs()
}
watch(activeBackend, startBackendSession, { immediate: true })
