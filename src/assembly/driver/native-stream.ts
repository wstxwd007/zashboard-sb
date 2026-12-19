// One serial worker per dashboard channel. Cancelling also interrupts backoff.
type Options<T> = {
  signal: AbortSignal
  open: (signal: AbortSignal) => AsyncIterable<T>
  receive: (batch: T, first: boolean) => void
  interrupted: (retrying: boolean) => void
  heartbeat?: boolean
  delayMs?: number
  timeoutMs?: number
}

const workers = new Map<string, { controller: AbortController; done: Promise<void> }>()

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(finish, ms)
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    signal.addEventListener('abort', finish, { once: true })
    if (signal.aborted) finish()
  })
}

async function consume<T>(options: Options<T>, signal: AbortSignal) {
  let failures = 0
  while (!signal.aborted) {
    const attempt = new AbortController()
    const combined = AbortSignal.any([signal, attempt.signal])
    let timer: ReturnType<typeof setTimeout> | undefined
    let first = true
    let started = 0
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => attempt.abort(), options.timeoutMs ?? 15000)
    }
    arm()
    let fatal = false
    try {
      for await (const batch of options.open(combined)) {
        if (combined.aborted) break
        if (first) {
          started = Date.now()
          clearTimeout(timer)
        }
        if (options.heartbeat) arm()
        options.receive(batch, first)
        first = false
      }
    } catch (error) {
      // Connect: invalid argument, permission denied, unimplemented, unauthenticated.
      const code = (error as { code?: number } | null)?.code
      fatal = [3, 7, 12, 16].includes(code ?? 0)
    } finally {
      clearTimeout(timer)
      attempt.abort()
    }
    if (signal.aborted) return
    if (started && Date.now() - started >= 30000) failures = 0
    if (fatal || failures >= 7) {
      options.interrupted(false)
      return
    }
    options.interrupted(true)
    const base = Math.min(30000, (options.delayMs ?? 1000) * 2 ** failures++)
    await sleep(base + Math.floor(Math.random() * base / 5), signal)
  }
}

export function runNativeStream<T>(key: string, options: Options<T>) {
  if (options.signal.aborted) return Promise.resolve()
  const previous = workers.get(key)
  previous?.controller.abort()
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, options.signal])
  const done = Promise.resolve(previous?.done)
    .then(() => consume(options, signal))
    .finally(() => {
      if (workers.get(key)?.controller === controller) workers.delete(key)
    })
  workers.set(key, { controller, done })
  return done
}
