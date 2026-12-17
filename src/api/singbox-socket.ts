// sing-box emits one JSON frame per sample. Do not debounce logs or drop bursts.
// Bound retries across consecutive short-lived connections; reset only on a valid frame.
export const openSingboxSocket = <T>(url: string, onData: (sample: T) => void) => {
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false
  let attempts = 0
  const reconnect = () => {
    if (closed || attempts >= 8 || timer !== undefined) return
    const delay = Math.min(15000, 1000 * 2 ** attempts++)
    timer = setTimeout(() => { timer = undefined; connect() }, delay)
  }
  const connect = () => {
    if (closed) return
    let current: WebSocket
    try { current = new WebSocket(url) } catch { reconnect(); return }
    socket = current
    current.onmessage = (event) => {
      if (closed || current !== socket || typeof event.data !== 'string') return
      let sample: T
      try { sample = JSON.parse(event.data) } catch { return }
      if (!sample || typeof sample !== 'object') return
      attempts = 0
      onData(sample)
    }
    current.onclose = (event) => {
      if (closed || current !== socket) return
      current.onmessage = null
      current.onclose = null
      socket = undefined
      // Policy violation or explicit authentication rejection is not transient.
      if (event.code !== 1008 && event.code !== 4001 && event.code !== 4401 && event.code !== 4403) reconnect()
    }
  }
  connect()
  return { close: () => {
    if (closed) return
    closed = true
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    if (socket) {
      socket.onmessage = null
      socket.onclose = null
      socket.close()
      socket = undefined
    }
  } }
}
