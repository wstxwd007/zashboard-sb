import type { Backend } from '@/types'

export function pairingReady(form: Pick<Backend, 'nativeMetrics'> | null) {
  if (!form) return false
  const pair = form.nativeMetrics
  return !pair || (pair.paired === true && !!pair.endpoint?.trim())
}
