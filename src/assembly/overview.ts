import { ref, shallowRef, watch } from 'vue'
import { can } from './backend'
import { activeConnections, downloadTotal, uploadTotal } from './connections'
import { driver } from './driver'
import { appendBounded } from './performance-buffers'

const trafficStream = () => driver().metrics.traffic()

const memoryStream = () => driver().metrics.memory()

export interface HistoryPoint {
  name: number
  value: [number, number]
  init?: boolean
}

export const timeSaved = 60
const bufferPoints = 2
const savedPoints = timeSaved + bufferPoints

const appendHistory = (history: HistoryPoint[], timestamp: number, value: number): HistoryPoint[] =>
  appendBounded(history, { name: timestamp, value: [timestamp, value] }, savedPoints)

const makeInitValue = (): HistoryPoint[] => {
  const now = Date.now()

  return new Array(savedPoints).fill(0).map((_, i) => {
    const timestamp = now - (savedPoints - 1 - i) * 1000

    return { name: timestamp, value: [timestamp, 0] as [number, number], init: true }
  })
}

export const memory = ref<number>(0)
export const memoryHistory = shallowRef(makeInitValue())
export const connectionsHistory = shallowRef(makeInitValue())

export const downloadSpeed = ref<number>(0)
export const uploadSpeed = ref<number>(0)
export const downloadSpeedHistory = shallowRef(makeInitValue())
export const uploadSpeedHistory = shallowRef(makeInitValue())

let cancel: (() => void) | undefined

const toHistoryPoints = (samples: { at: number; value: number }[]): HistoryPoint[] =>
  samples
    .filter((sample) => Number.isFinite(sample.at))
    .slice(-savedPoints)
    .map((sample) => ({ name: sample.at, value: [sample.at, sample.value] as [number, number] }))

const seedHistory = async () => {
  const history = driver().metrics.history

  if (!history || !can('metricsHistory')) return

  try {
    const samples = await history()
    const download = toHistoryPoints(samples.download)

    if (!download.length) return

    downloadSpeedHistory.value = download
    uploadSpeedHistory.value = toHistoryPoints(samples.upload)
    memoryHistory.value = toHistoryPoints(samples.memory)
    connectionsHistory.value = toHistoryPoints(samples.connections)
  } catch {}
}

export const initSatistic = () => {
  stopSatistic()

  seedHistory()

  const { data: memoryWsData, close: memoryWsClose } = memoryStream()
  const unwatchMemory = watch(
    () => memoryWsData.value,
    (data) => {
      if (!data) return
      const timestamp = Date.now().valueOf()

      if (data.inuse === 0) {
        return
      }

      memory.value = data.inuse
      memoryHistory.value = appendHistory(memoryHistory.value, timestamp, data.inuse)
      connectionsHistory.value = appendHistory(
        connectionsHistory.value,
        timestamp,
        activeConnections.value.length,
      )
    },
  )

  const { data: trafficWsData, close: trafficWsClose } = trafficStream()
  const unwatchTraffic = watch(
    () => trafficWsData.value,
    (data) => {
      if (!data) return

      const timestamp = Date.now().valueOf()

      downloadSpeed.value = data.down
      uploadSpeed.value = data.up
      if (data.downTotal != null && data.upTotal != null) {
        downloadTotal.value = data.downTotal
        uploadTotal.value = data.upTotal
      }

      downloadSpeedHistory.value = appendHistory(downloadSpeedHistory.value, timestamp, data.down)
      uploadSpeedHistory.value = appendHistory(uploadSpeedHistory.value, timestamp, data.up)
    },
  )

  cancel = () => {
    memoryWsClose()
    trafficWsClose()
    unwatchMemory()
    unwatchTraffic()
  }
}

export const stopSatistic = () => {
  cancel?.()
  cancel = undefined
  memory.value = 0
  downloadSpeed.value = 0
  uploadSpeed.value = 0
  downloadSpeedHistory.value = makeInitValue()
  uploadSpeedHistory.value = makeInitValue()
  memoryHistory.value = makeInitValue()
  connectionsHistory.value = makeInitValue()
}

