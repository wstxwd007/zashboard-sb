import { createNativeClient } from '@/api/native/client'
import { getUrlFromBackend } from '@/helper/utils'
import type { Backend } from '@/types'
import type { ProbeResult } from '@/helper/connectivity'
import { Code, ConnectError } from '@connectrpc/connect'

export async function fetchNativeBackendVersion(backend: Backend, signal?: AbortSignal) {
  const client = createNativeClient(getUrlFromBackend(backend), backend.password)
  try {
    const version = await client.verify(signal)
    return /^sing-box\s/i.test(version.version) ? version.version : 'sing-box ' + version.version
  } finally { client.dispose() }
}
export async function probeNativeBackend(backend: Backend, timeout: number, signal?: AbortSignal): Promise<ProbeResult> {
  const start = Date.now()
  const deadline = AbortSignal.timeout(timeout)
  const combined = signal ? AbortSignal.any([deadline, signal]) : deadline
  try {
    await fetchNativeBackendVersion(backend, combined)
    return { ok: true, latency: Date.now() - start }
  } catch (error) {
    const code = ConnectError.from(error).code
    const kind = code === Code.Unauthenticated || code === Code.PermissionDenied
      ? 'unauthorized' : combined.aborted || code === Code.DeadlineExceeded ? 'timeout'
      : code === Code.Unavailable || code === Code.Unknown ? 'network' : 'http'
    return { ok: false, latency: Date.now() - start, kind, message: 'Native API verification failed' }
  }
}
