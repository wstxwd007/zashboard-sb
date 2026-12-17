import { createAutomaticRefresh } from '@/assembly/automatic-refresh'
import { core, Core } from '@/assembly/backend'
import { activeBackend } from '@/store/setup'
import { activeConnections, connectionAccessor, disconnectById } from '@/assembly/connections'
import { driver } from '@/assembly/driver'
import { nativeProxies } from '@/assembly/driver/native-proxies'
import { GLOBAL, IPV6_TEST_URL, NOT_CONNECTED, PROXY_TYPE } from '@/constant'
import { notifyRequestError } from '@/helper/request-error'
import { automaticDisconnection, iconReflectList, IPv6test } from '@/store/settings'

import type { Backend, Proxy } from '@/types'
import { last } from 'lodash'
import { IPv6Map, proxyGroupList, proxyMap, proxyProviederList } from './state'

const getIPv6FromExtra = (proxy: Proxy) => {
  const ipv6History = proxy.extra?.[IPV6_TEST_URL]?.history

  return (last(ipv6History)?.delay ?? NOT_CONNECTED) > NOT_CONNECTED
}

let fetchTime = 0

export const fetchProxies = async () => {
  if (core.value !== Core.Singbox) return
  const backend = activeBackend.value
  const nowTime = ++fetchTime

  const native = nativeProxies()
  if (backend?.type === 'native' && !native) return
  const { proxies, providers } = await (native ? native.fetch() : driver().proxies.fetch())

  if (fetchTime !== nowTime || activeBackend.value !== backend) {
    return
  }

  const sortIndex = proxies[GLOBAL]?.all ?? []
  const allProviderProxies: Record<string, Proxy> = {}

  for (const provider of providers) {
    for (const proxy of provider.proxies) {
      proxy['provider-name'] ||= provider.name
      allProviderProxies[proxy.name] = proxy
    }
  }

  proxyMap.value = {
    ...allProviderProxies,
    ...proxies,
  }
  proxyGroupList.value = Object.values(proxies)
    .filter((proxy) => proxy.all?.length && proxy.name !== GLOBAL)
    .sort((prev, next) => {
      const prevIndex = sortIndex.indexOf(prev.name)
      const nextIndex = sortIndex.indexOf(next.name)

      if (prevIndex === -1 && nextIndex === -1) {
        return 0
      }
      if (prevIndex === -1) {
        return 1
      }
      if (nextIndex === -1) {
        return -1
      }
      return prevIndex - nextIndex
    })
    .map((proxy) => proxy.name)

  proxyProviederList.value = providers


  Object.entries(proxyMap.value).forEach(([name, proxy]) => {
    const iconReflect = iconReflectList.value.find((icon) => icon.name === name)

    if (iconReflect) {
      proxyMap.value[name].icon = iconReflect.icon
    }
    if (IPv6test.value && getIPv6FromExtra(proxy)) {
      IPv6Map.value[name] = true
    }

  })

}

const autoRefresh = createAutomaticRefresh<Backend>(fetchProxies, 1000)
export const resetAutomaticProxyRefresh = () => {
  fetchTime++
  autoRefresh.reset()
}
export const refreshProxiesAutomatically = () => {
  const backend = activeBackend.value
  return core.value === Core.Singbox && backend ? autoRefresh.run(backend) : Promise.resolve()
}

export const handlerProxySelect = async (proxyGroupName: string, proxyName: string) => {
  try {
    const backend = activeBackend.value
    const proxyGroup = proxyMap.value[proxyGroupName]
    if (!proxyGroup || proxyGroup.selectable === false) return

    if (proxyGroup.type.toLowerCase() === PROXY_TYPE.LoadBalance) return
    if (proxyGroup.now === proxyName) {
      await fetchProxies()
      if (proxyGroup.now === proxyName) return
    }

    if (activeBackend.value !== backend) return
    const native = nativeProxies()
    if (native) await native.select(proxyGroupName, proxyName)
    else if (backend?.type === 'native') throw new Error('Native proxy session unavailable')
    else await driver().proxies.select(proxyGroupName, proxyName)
    if (activeBackend.value !== backend || !proxyMap.value[proxyGroupName]) return
    if (!native) proxyMap.value[proxyGroupName].now = proxyName

    if (automaticDisconnection.value) {
      activeConnections.value
        .filter((c) => connectionAccessor().chains(c).includes(proxyGroupName))
        .forEach((c) => disconnectById(c.id).catch(() => {}))
    }
    void fetchProxies().catch(() => {})
  } catch (e) {
    notifyRequestError(e)
  }
}

export const updateProxyProvider = (name: string) => driver().proxies.updateProvider(name)

export const proxyProviderHealthCheck = (name: string) => driver().proxies.healthCheckProvider(name)

export const fetchSmartWeights = () => driver().proxies.fetchSmartWeights()
