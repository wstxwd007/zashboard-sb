import ipaddr from 'ipaddr.js'

type Answer = { type: number; data: string }

export type DnsGeoResult<T> =
  | { status: 'no-address' | 'non-public' }
  | { status: 'unavailable'; ip: string }
  | { status: 'resolved'; ip: string; info: T }

// Only globally scoped address records are candidates for external enrichment.
// Do not disclose private, fake, reserved, malformed or non-address answers.
export function publicDnsAddress(answer: Answer): string | undefined {
  if ((answer.type !== 1 && answer.type !== 28) || typeof answer.data !== 'string') return
  const raw = answer.data.trim()
  if (raw.includes('%') || !ipaddr.isValid(raw)) return
  const address = ipaddr.parse(raw)
  if (answer.type === 1) {
    if (address.kind() !== 'ipv4') return
    const ipv4 = address as ipaddr.IPv4
    // Reject non-canonical textual IPv4 forms and benchmark/FakeIP space explicitly.
    if (ipv4.toString() !== raw || ipv4.range() !== 'unicast' ||
        ipv4.match(ipaddr.IPv4.parse('198.18.0.0'), 15) ||
        ipv4.match(ipaddr.IPv4.parse('192.0.0.0'), 24)) return
    return ipv4.toString()
  }
  if (address.kind() !== 'ipv6') return
  const ipv6 = address as ipaddr.IPv6
  if (ipv6.range() !== 'unicast' || !ipv6.match(ipaddr.IPv6.parse('2000::'), 3)) return
  return ipv6.toString()
}

export async function lookupDnsGeo<T extends { ip: string }>(
  answers: readonly Answer[],
  lookup: (ip: string) => Promise<T>,
): Promise<DnsGeoResult<T>> {
  const addressRecords = answers.filter(({ type }) => type === 1 || type === 28)
  if (!addressRecords.length) return { status: 'no-address' }
  const ip = addressRecords.map(publicDnsAddress).find(Boolean)
  if (!ip) return { status: 'non-public' }
  try {
    const info = await lookup(ip)
    // Reject a provider result for a different address (including caller IP).
    if (publicDnsAddress({ type: ip.includes(':') ? 28 : 1, data: info.ip }) !== ip)
      return { status: 'unavailable', ip }
    return { status: 'resolved', ip, info }
  } catch {
    // DNS results already succeeded. No fallback to another external service,
    // no retries, and never turn auxiliary lookup failure into a DNS error.
    return { status: 'unavailable', ip }
  }
}
