import { core, Core } from './backend'
import { activeConnections, disconnectById } from './connections'
import { automaticDisconnection } from '@/store/settings'
import { activeBackend } from '@/store/setup'
import type { Config, DNSQuery } from '@/types'
import { ref } from 'vue'
import { driver } from './driver'

export const defaultConfig: Config = {
  port: 0,
  'socks-port': 0,
  'redir-port': 0,
  'tproxy-port': 0,
  'mixed-port': 0,
  'allow-lan': false,
  'bind-address': '',
  mode: '',
  'mode-list': [],
  modes: [],
  'log-level': '',
  ipv6: false,
  tun: {
    enable: false,
    stack: '',
  },
}

export const configs = ref<Config>({ ...defaultConfig })

export const fetchConfigs = async () => {
  if (core.value !== Core.Singbox) return
  const backend = activeBackend.value
  const result = await driver().config.fetch()
  if (activeBackend.value === backend) configs.value = { ...defaultConfig, ...result }
}

export const updateConfigs = async (cfg: Record<string, string | boolean | object | number>) => {
  const backend = activeBackend.value
  const previous = configs.value.mode
  if (core.value !== Core.Singbox) throw new Error('No verified sing-box backend')
  await driver().config.patch(cfg)
  if (activeBackend.value !== backend) return
  await fetchConfigs()
  if (typeof cfg.mode === 'string' && cfg.mode !== previous && automaticDisconnection.value && activeBackend.value === backend) {
    activeConnections.value.filter((conn) => conn.rule?.includes('clash_mode')).forEach((conn) => { void disconnectById(conn.id).catch(() => {}) })
  }
}

export const reloadConfigs = () => driver().config.reload()

export const loadConfigs = (config: { path?: string; payload?: string }, force?: boolean) =>
  driver().config.load(config, force)

export const updateGeoData = () => driver().config.updateGeoData()

export const flushFakeIP = () => driver().config.flushFakeIP()

export const flushDNSCache = () => driver().config.flushDNSCache()

export const queryDNS = (params: { name: string; type: string }): Promise<DNSQuery> =>
  driver().config.queryDNS(params)
