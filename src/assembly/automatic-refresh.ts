// Only automatic reads share work. Explicit refreshes and mutations bypass this gate.
export const createAutomaticRefresh = <K>(request: () => Promise<void>, windowMs: number) => {
  type Entry = { key: K; pending?: Promise<void>; completed?: number }
  let entry: Entry | undefined
  const run = (key: K): Promise<void> => {
    if (entry && entry.key === key) {
      if (entry.pending) return entry.pending
      if (entry.completed !== undefined && Date.now() - entry.completed < windowMs) {
        return Promise.resolve()
      }
    }
    const current: Entry = { key }
    entry = current
    const task = request().then(() => {
      if (entry === current) current.completed = Date.now()
    }).finally(() => {
      if (entry === current) current.pending = undefined
    })
    current.pending = task
    return task
  }
  return { run, reset: () => { entry = undefined } }
}
