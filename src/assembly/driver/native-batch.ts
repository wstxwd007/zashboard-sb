type Entry = { tag: string; type: string; urlTestTime: bigint; urlTestDelay: number }
type Pending = (entry: Entry | undefined) => void

// URLTest only acknowledges dispatch. A worker remains occupied until the
// shared outbound subscription delivers a fresh timestamp or a deadline.
export function createNativeBatch(
  send: (tag: string, signal: AbortSignal) => Promise<unknown>,
  timeoutMs = 15000,
) {
  let latest = new Map<string, Entry>()
  let active: AbortController | undefined
  const waiters = new Map<string, Pending>()

  function update(items: readonly Entry[]) {
    latest = new Map(items.map(item => [item.tag, item]))
    for (const [tag, notify] of waiters) notify(latest.get(tag))
  }

  async function test(tag: string, signal: AbortSignal) {
    const before = latest.get(tag)
    if (!before || signal.aborted) return false
    const timeout = new AbortController()
    const combined = AbortSignal.any([signal, timeout.signal])
    let complete!: (ok: boolean) => void
    const result = new Promise<boolean>(resolve => { complete = resolve })
    const stop = () => complete(false)
    combined.addEventListener('abort', stop, { once: true })
    const timer = setTimeout(() => timeout.abort(), timeoutMs)
    waiters.set(tag, item => {
      if (!item || (before.urlTestTime > 0n && !item.urlTestTime)) return complete(false)
      if (item.urlTestTime > before.urlTestTime) {
        complete(item.urlTestDelay > 0 && item.urlTestDelay < 65535)
      }
    })
    try {
      await send(tag, combined)
      return await result
    } catch {
      return false
    } finally {
      clearTimeout(timer)
      combined.removeEventListener('abort', stop)
      waiters.delete(tag)
    }
  }

  return {
    update,
    busy: () => !!active,
    cancel: () => active?.abort(),
    async run(groups: readonly { tag: string }[], progress: (done: number, total: number) => void) {
      if (active) return
      const controller = new AbortController()
      active = controller
      const excluded = new Set(groups.map(group => group.tag))
      const queue = [...latest.values()].filter(item =>
        item.tag && !excluded.has(item.tag) &&
        !['selector', 'urltest', 'block', 'reject', 'reject-drop', 'dns'].includes(item.type.toLowerCase()),
      )
      let cursor = 0
      let done = 0
      let success = 0
      async function worker() {
        while (!controller.signal.aborted && cursor < queue.length) {
          const item = queue[cursor++]
          const ok = await test(item.tag, controller.signal)
          if (controller.signal.aborted) return
          if (ok) success++
          progress(++done, queue.length)
        }
      }
      try {
        await Promise.all([worker(), worker()])
        if (!controller.signal.aborted) return { total: done, success, failed: done - success }
      } finally {
        active = undefined
      }
    },
  }
}
