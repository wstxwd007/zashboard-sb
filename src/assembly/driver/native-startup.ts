import { Code, ConnectError } from '@connectrpc/connect'

// Retry only active session startup. Settings probes keep their own deadlines.
export async function verifyNativeStartup<T>(
  verify: () => Promise<T>,
  current: () => boolean,
  delays: readonly number[] = [1000, 2000, 4000, 8000],
): Promise<T> {
  for (let i = 0; ; i++) {
    if (!current()) throw new DOMException('Session changed', 'AbortError')
    try {
      return await verify()
    } catch (error) {
      if (!(error instanceof ConnectError) ||
        ![Code.Unavailable, Code.DeadlineExceeded, Code.Unknown].includes(error.code) ||
        !current() || i >= delays.length) throw error
      await new Promise<void>(resolve => setTimeout(resolve, delays[i]))
    }
  }
}
