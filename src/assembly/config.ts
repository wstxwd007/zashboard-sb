import { core, Core, nativeModeAvailable } from './backend'
import { nativeModeClient } from './driver/native-metrics'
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
  if (backend?.type === 'native') {
    const client = nativeModeClient()
    if (!client) return
    try {
      const status = await client.mode()
      if (activeBackend.value !== backend) return
      const modeList = status.modeList.filter(mode => typeof mode === 'string' && !!mode)
      nativeModeAvailable.value = modeList.length > 0 && modeList.includes(status.currentMode)
      configs.value = { ...defaultConfig, mode: status.currentMode, 'mode-list': modeList }
    } catch {
      if (activeBackend.value === backend) { nativeModeAvailable.value = false; configs.value = { ...defaultConfig } }
    }
    return
  }
  const result = await driver().config.fetch()
  if (activeBackend.value === backend) configs.value = { ...defaultConfig, ...result }
}

export const updateConfigs = async (cfg: Record<string, string | boolean | object | number>) => {
  const backend = activeBackend.value
  const previous = configs.value.mode
  if (core.value !== Core.Singbox) throw new Error('No verified sing-box backend')
  if (backend?.type === 'native') {
    const client = nativeModeClient()
    if (!client || !nativeModeAvailable.value || Object.keys(cfg).length !== 1 || typeof cfg.mode !== 'string' || !configs.value['mode-list'].includes(cfg.mode)) throw new Error('Unsupported Native configuration write')
    await client.setMode(cfg.mode)
  } else await driver().config.patch(cfg)
  if (activeBackend.value !== backend) return
  await fetchConfigs()
  if (typeof cfg.mode === 'string' && cfg.mode !== previous && automaticDisconnection.value && activeBackend.value === backend) {
    activeConnections.value.filter((conn) => conn.rule?.includes('clash_mode')).forEach((conn) => { void disconnectById(conn.id).catch(() => {}) })
  }
}

export const flushFakeIP = () => driver().config.flushFakeIP()

export const flushDNSCache = () => driver().config.flushDNSCache()

export const queryDNS = (params: { name: string; type: string }): Promise<DNSQuery> =>
  driver().config.queryDNS(params)
