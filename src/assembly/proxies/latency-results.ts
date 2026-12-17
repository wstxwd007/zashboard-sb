// Session-local results are authoritative for the last dashboard test, even when
// the Clash API returns an older history on the next /proxies refresh.
export type TestResult = { delay: number; status: 'success' | 'failed' | 'timeout'; time: string }
export type TestTicket = { name: string; generation: number; sequence: number }

export const normalizeTestResult = (delay: unknown, timedOut = false): TestResult => ({
  delay: typeof delay === 'number' && Number.isFinite(delay) && delay > 0 ? delay : 0,
  status: typeof delay === 'number' && Number.isFinite(delay) && delay > 0
    ? 'success' : timedOut ? 'timeout' : 'failed',
  time: new Date().toISOString(),
})

export const createLatencyResults = (results: Map<string, TestResult>) => {
  let generation = 0
  let sequence = 0
  const latest = new Map<string, number>()
  const begin = (name: string): TestTicket => {
    const ticket = { name, generation, sequence: ++sequence }
    latest.set(name, ticket.sequence)
    return ticket
  }
  const isCurrent = (ticket: TestTicket) =>
    ticket.generation === generation && latest.get(ticket.name) === ticket.sequence
  const finish = (ticket: TestTicket, result: TestResult) => {
    if (!isCurrent(ticket)) return false
    results.set(ticket.name, result)
    return true
  }
  const reset = () => {
    generation++
    latest.clear()
    results.clear()
  }
  return { begin, isCurrent, finish, reset }
}
