// sing-box 1.14.4 Clash API contract; all other capabilities default to false.
const supported = new Set<string>([
  'traceLogLevel', 'silentLogLevel', 'latencyTest', 'nodeLatencyTest',
  'customTestUrl', 'modeChange', 'flushDNSCache', 'flushFakeIP', 'dnsQuery',
  'connectionsClose',
])

export const supportsSingboxCapability = (cap: string) => supported.has(cap)
export const isSingboxVersion = (value: unknown): value is string => typeof value === 'string' && /^sing-box\s+\S+/i.test(value.trim())
export const isModePatch = (config: Record<string, unknown>): config is { mode: string } => Object.keys(config).length === 1 && typeof config.mode === 'string' && config.mode.trim().length > 0
