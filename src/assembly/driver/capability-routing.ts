// Protocol-independent ownership. No network calls or implicit write fallback.
export type Channel = 'clash' | 'native'
export type ApiMode = Channel | 'hybrid'
export const capabilities = [
  'version', 'status', 'connections', 'closeConnection', 'logs', 'proxies',
  'selectProxy', 'mode', 'customDelay', 'nativeUrlTest', 'rules', 'dnsQuery',
  'flushDNS', 'flushFakeIP', 'upgradeUI', 'stun', 'networkQuality',
] as const
export type Capability = typeof capabilities[number]
export type Evidence = Readonly<Partial<Record<Channel, ReadonlySet<Capability>>>>
export type Ownership = Readonly<Partial<Record<Capability, Channel>>>
const clashOnly = new Set<Capability>(['customDelay', 'rules', 'dnsQuery', 'flushDNS', 'flushFakeIP', 'upgradeUI'])
const nativeOnly = new Set<Capability>(['nativeUrlTest', 'stun', 'networkQuality'])

export function planOwnership(mode: ApiMode, evidence: Evidence, paired = false): Ownership {
  if (mode === 'hybrid' && !paired) throw new Error('Explicit endpoint pairing required')
  const result: Partial<Record<Capability, Channel>> = {}
  for (const capability of capabilities) {
    const candidates: Channel[] = mode === 'hybrid' ? ['native', 'clash'] : [mode]
    for (const channel of candidates) {
      if (channel === 'native' && clashOnly.has(capability)) continue
      if (channel === 'clash' && nativeOnly.has(capability)) continue
      if (evidence[channel]?.has(capability)) {
        result[capability] = channel
        break
      }
    }
  }
  return Object.freeze(result)
}

// Bind writes to the planned owner exactly once. Transport failure is not evidence
// that a mutation did not execute; callers must reconcile before explicit retry.
export async function dispatchOwned<T>(
  ownership: Ownership,
  capability: Capability,
  invoke: (channel: Channel) => Promise<T>,
): Promise<T> {
  const owner = ownership[capability]
  if (!owner) throw new Error(`Unavailable capability: ${capability}`)
  return invoke(owner)
}
