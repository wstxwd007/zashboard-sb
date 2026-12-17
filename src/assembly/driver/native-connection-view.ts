import type { NativeWireConnection } from '@/api/native/client'
import type { Connection } from '@/types'
import type { NativeConnectionRow } from './native-connections'

// Do not interpret an unbracketed IPv6 address as a host:port pair.
export function splitNativeAddress(address: string): [string, string] {
  const bracketed = /^\[([^\]]+)\]:(\d+)$/.exec(address)
  if (bracketed) return [bracketed[1], bracketed[2]]
  const simple = /^([^:]+):(\d+)$/.exec(address)
  return simple ? [simple[1], simple[2]] : [address, '']
}

export function toConnectionView(row: NativeConnectionRow<NativeWireConnection>): Connection | undefined {
  const c = row.connection
  if (c.outboundType === 'dns') return
  const [sourceIP, sourcePort] = splitNativeAddress(c.source)
  const [destinationIP, destinationPort] = splitNativeAddress(c.destination)
  const p = c.processInfo
  return {
    id: c.id, start: Number(c.createdAt),
    upload: Number(c.uplinkTotal), download: Number(c.downlinkTotal),
    uploadSpeed: c.closedAt ? 0 : Number(row.uplinkDelta),
    downloadSpeed: c.closedAt ? 0 : Number(row.downlinkDelta),
    chains: [...c.chainList], rule: c.rule || 'final', rulePayload: '',
    nativeClosedAt: Number(c.closedAt), nativeFinalTotalsKnown: row.finalTotalsKnown,
    metadata: {
      sourceIP, sourcePort, destinationIP, destinationPort,
      host: c.domain, network: c.network,
      type: [c.inboundType, c.inbound].filter(Boolean).join('/'),
      inboundName: c.inbound, inboundUser: c.user,
      process: '', processPath: p?.processPath || p?.packageNames[0] || '',
      uid: p?.userId ?? -1,
      destinationGeoIP: '', destinationIPASN: '', sourceGeoIP: '', sourceIPASN: '',
      dnsMode: '', dscp: 0, inboundIP: '', inboundPort: '', remoteDestination: '',
      sniffHost: '', specialProxy: '', specialRules: '', smartBlock: '',
    },
  }
}
