import type { ProbeResult } from '@/helper/connectivity'
import type { Backend } from '@/types'
import { driver } from './driver'
import { probeNativeBackend } from './driver/native-probe'

export const probeBackend = (
  backend: Backend,
  timeout: number = 10000,
  signal?: AbortSignal,
  authenticate = false,
): Promise<ProbeResult> => backend.type === 'native'
  ? probeNativeBackend(backend, timeout, signal)
  : driver().system.probe(backend, timeout, signal, authenticate)

export const isBackendAvailable = (backend: Backend, timeout: number = 10000) =>
  probeBackend(backend, timeout).then((result) => result.ok)
