// A session-scoped shared subscription primitive. The transport must honor abort
// and resolve only after its stream is closed. No implicit reconnect or fallback.
export type StatusSource<T> = (signal: AbortSignal, emit: (sample: T) => void) => Promise<void>
export type Listener<T> = (sample: T) => void

export function createSharedStatus<T>(source: StatusSource<T>, onError: (error: unknown) => void) {
  const listeners = new Map<symbol, Listener<T>>()
  let current: AbortController | undefined
  let task: Promise<void> | undefined
  let disposed = false
  let restartRequested = false
  let latest: { value: T } | undefined

  const start = () => {
    if (disposed || !listeners.size || task) return
    const controller = new AbortController()
    current = controller
    latest = undefined
    // Defer invocation so synchronous source errors follow the same cleanup path.
    task = Promise.resolve().then(() => source(controller.signal, sample => {
      if (disposed || controller.signal.aborted || current !== controller) return
      latest = { value: sample }
      for (const listener of [...listeners.values()]) {
        try { listener(sample) } catch (error) { onError(error) }
      }
    })).catch(error => {
      if (!controller.signal.aborted && !disposed) onError(error)
    }).finally(() => {
      current = undefined
      task = undefined
      latest = undefined
      const restart = restartRequested
      restartRequested = false
      if (restart) start()
    })
  }

  return {
    subscribe(listener: Listener<T>) {
      if (disposed) throw new Error('Status session disposed')
      const id = Symbol()
      listeners.set(id, listener)
      if (latest && !current?.signal.aborted) {
        try { listener(latest.value) } catch (error) { onError(error) }
      }
      if (current?.signal.aborted) restartRequested = true
      start()
      return () => {
        listeners.delete(id)
        if (!listeners.size) {
          restartRequested = false
          latest = undefined
          current?.abort()
        }
      }
    },
    async dispose() {
      disposed = true
      listeners.clear()
      latest = undefined
      restartRequested = false
      current?.abort()
      await task
    },
  }
}
