import type { GroupItem, NativeGroup } from '@/api/native/client'
import type { Proxy } from '@/types'

export function nativeProxyView(groups: readonly NativeGroup[], outbounds: readonly GroupItem[]): Record<string, Proxy> {
  const nodes: Record<string, Proxy> = Object.create(null)
  const item = (outbound: GroupItem): Proxy => {
    const seconds = Number(outbound.urlTestTime)
    const millis = seconds * 1000
    const history = seconds > 0 && Number.isSafeInteger(millis) && millis <= 8640000000000000 &&
      Number.isFinite(outbound.urlTestDelay) && outbound.urlTestDelay >= 0
      ? [{ time: new Date(millis).toISOString(), delay: outbound.urlTestDelay }]
      : []
    return { name: outbound.tag, type: outbound.type, history, extra: {}, now: '', icon: '' }
  }
  for (const group of groups) {
    for (const member of group.items) nodes[member.tag] = item(member)
  }
  for (const outbound of outbounds) nodes[outbound.tag] = item(outbound)
  for (const group of groups) {
    nodes[group.tag] = {
      ...nodes[group.tag], name: group.tag, type: group.type,
      history: nodes[group.tag]?.history ?? [], extra: {}, icon: '',
      all: group.items.map(member => member.tag), now: group.selected, selectable: group.selectable,
    }
  }
  return nodes
}
