import { isModePatch } from '../singbox-contract'
import {
  createClashWebSocket,
  disconnectAllClashAPI,
  disconnectClashByIdAPI,
  fetchClashVersion,
  fetchProxiesAPI,
  fetchProxyGroupLatencyAPI,
  fetchProxyLatencyAPI,
  fetchRulesAPI,
  flushDNSCacheAPI,
  flushFakeIPAPI,
  getConfigsAPI,
  patchConfigsAPI,
  probeClashChannel,
  queryDNSAPI,
  selectProxyAPI,
} from '@/api/clash'
import { proxyMap } from '@/assembly/proxies/state'
import { PROXY_TYPE } from '@/constant'
import type { ClashConnectionRawMessage, Connection, Log } from '@/types'
import { head } from 'lodash'
import { shallowRef, watch } from 'vue'
import type {
  ConnectionAccessor,
  ConnectionsPayload,
  Driver,
  MemorySample,
  Stream,
  TrafficSample,
} from './types'

const unsupported = async (): Promise<never> => { throw new Error('Unsupported by sing-box') }

const done = (request: Promise<unknown>): Promise<void> => request.then(() => undefined)

const asClash = (connection: Connection) => connection as ClashConnectionRawMessage

const getNetwork = (c: ClashConnectionRawMessage) => {
  const { destinationPort, sniffHost, network } = c.metadata

  if ((destinationPort === '443' || sniffHost) && network === 'udp') {
    return 'quic'
  }

  return network
}

const getHostname = (c: ClashConnectionRawMessage) =>
  c.metadata.host || c.metadata.sniffHost || c.metadata.destinationIP

const getFinalProxyType = (c: ClashConnectionRawMessage) =>
  proxyMap.value[head(c.chains) || '']?.type.toLowerCase()

const accessor: ConnectionAccessor = {
  chains: (connection) => asClash(connection).chains,
  download: (connection) => asClash(connection).download,
  upload: (connection) => asClash(connection).upload,
  start: (connection) => asClash(connection).start,
  rule: (connection) => {
    const clash = asClash(connection)

    return clash.rulePayload ? `${clash.rule}: ${clash.rulePayload}` : clash.rule
  },
  rulePayload: (connection) => asClash(connection).rulePayload,
  sourceIP: (connection) => asClash(connection).metadata.sourceIP,
  sourcePort: (connection) => asClash(connection).metadata.sourcePort,
  network: (connection) => getNetwork(asClash(connection)),
  networkType: (connection) => {
    const clash = asClash(connection)

    return `${clash.metadata.type} | ${getNetwork(clash)}`
  },
  hostname: (connection) => getHostname(asClash(connection)),
  host: (connection) => {
    const clash = asClash(connection)
    const host = getHostname(clash)

    if (host.includes(':')) {
      return `[${host}]:${clash.metadata.destinationPort}`
    }
    return `${host}:${clash.metadata.destinationPort}`
  },
  process: (connection) => {
    const { metadata } = asClash(connection)

    return metadata.process || metadata.processPath?.replace(/^.*[/\\](.*)$/, '$1') || '-'
  },
  destination: (connection) => {
    const clash = asClash(connection)

    if (getFinalProxyType(clash) === PROXY_TYPE.Direct && clash.metadata.remoteDestination) {
      return clash.metadata.remoteDestination
    }

    return clash.metadata.destinationIP || clash.metadata.host
  },
  inboundUser: (connection) => {
    const { metadata } = asClash(connection)

    return metadata.inboundUser || metadata.inboundName || metadata.inboundPort || '-'
  },
  sniffHost: (connection) => asClash(connection).metadata.sniffHost,
  remoteAddress: (connection) => asClash(connection).metadata.remoteDestination,
  isDirect: (connection) => getFinalProxyType(asClash(connection)) === PROXY_TYPE.Direct,
  smartBlock: (connection) => asClash(connection).metadata.smartBlock,
}

const subscribeConnections = (): Stream<ConnectionsPayload> => {
  const ws = createClashWebSocket<{
    connections: ClashConnectionRawMessage[]
    downloadTotal: number
    uploadTotal: number
  }>('connections')
  const data = shallowRef<ConnectionsPayload>()

  const unwatch = watch(ws.data, (raw) => {
    if (!raw) return

    data.value = {
      connections: raw.connections ?? [],
      downloadTotal: raw.downloadTotal,
      uploadTotal: raw.uploadTotal,
    }
  })

  return {
    data,
    close: () => {
      unwatch()
      ws.close()
    },
  }
}

export const singboxDriver: Driver = {
  type: 'clash',

  system: {
    probe: (backend, timeout, signal) => probeClashChannel(backend, timeout, signal),
    fetchVersion: async () => (await fetchClashVersion()).data?.version || '',
    upgradeCore: unsupported,
    restartCore: unsupported,
    upgradeUI: unsupported,
    getStorage: unsupported,
    setStorage: unsupported,
    deleteStorage: unsupported,
  },

  metrics: {
    traffic: () => createClashWebSocket<TrafficSample>('traffic'),
    memory: () => createClashWebSocket<MemorySample>('memory'),
  },

  proxies: {
    fetch: async () => {
      const proxyRes = await fetchProxiesAPI()

      return {
        proxies: proxyRes.data.proxies,
        providers: [],
      }
    },
    select: (group, name) => done(selectProxyAPI(group, name)),
    clearFixed: unsupported,
    testNode: async (name, url, timeout) =>
      (await fetchProxyLatencyAPI(name, url, timeout)).data.delay,
    testProviderNode: unsupported,
    testGroup: async (group, url, timeout) =>
      (await fetchProxyGroupLatencyAPI(group, url, timeout)).data,
    updateProvider: unsupported,
    healthCheckProvider: unsupported,
    fetchSmartWeights: unsupported,
    flushSmartWeights: unsupported,
  },

  rules: {
    fetch: async () => {
      const ruleRes = await fetchRulesAPI()

      return {
        rules: (ruleRes.data.rules ?? []).map((rule) => {
          const proxy = rule.proxy

          return {
            ...rule,
            proxy: proxy.startsWith('route(') ? proxy.slice(6, -1) : proxy,
          }
        }),
        providers: [],
      }
    },
    updateProvider: unsupported,
    toggleDisabled: unsupported,
  },

  config: {
    fetch: async () => (await getConfigsAPI()).data,
    patch: (config) => isModePatch(config)
      ? done(patchConfigsAPI({ mode: config.mode })) : unsupported(),
    reload: unsupported,
    load: unsupported,
    updateGeoData: unsupported,
    flushFakeIP: () => done(flushFakeIPAPI()),
    flushDNSCache: () => done(flushDNSCacheAPI()),
    queryDNS: async (params) => (await queryDNSAPI(params)).data,
  },

  logs: {
    subscribe: (level, onBatch) => {
      const ws = createClashWebSocket<Log>('logs', { level })
      const unwatch = watch(ws.data, (data) => {
        if (data) onBatch([data])
      }, { flush: 'sync' })

      return {
        close: () => {
          unwatch()
          ws.close()
        },
      }
    },
  },

  connections: {
    accessor,
    subscribe: subscribeConnections,
    disconnect: (id) => done(disconnectClashByIdAPI(id)),
    disconnectAll: () => done(disconnectAllClashAPI()),
    block: unsupported,
  },
}
