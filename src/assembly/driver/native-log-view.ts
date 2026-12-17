import type { Log } from '@/types'

// Native log enum order: panic (0) through trace (6).
const levels = ['panic', 'fatal', 'error', 'warning', 'info', 'debug', 'trace'] as const

export function nativeLogView(message: { level: number; message: string }, threshold: string): Log | undefined {
  const level = levels[message.level]
  const limit = levels.findIndex(value => value === threshold)
  if (level === undefined || limit < 0 || message.level > limit) return
  return { type: level as Log['type'], payload: message.message }
}
