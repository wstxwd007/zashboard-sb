import { probeNative } from './protocol.mjs'

const base = document.getElementById('base')
const secret = document.getElementById('secret')
const run = document.getElementById('run')
const stop = document.getElementById('stop')
const result = document.getElementById('result')
let active
run.addEventListener('click', async () => {
  if (active) return
  const controller = new AbortController()
  active = controller
  run.disabled = true
  stop.disabled = false
  result.textContent = '执行只读验证…'
  try {
    const report = await probeNative({ base: base.value.trim(), secret: secret.value, signal: controller.signal })
    result.textContent = JSON.stringify(report, null, 2)
  } catch (error) {
    result.textContent = controller.signal.aborted ? '已取消' : `验证失败：${error instanceof Error ? error.message : 'unknown error'}`
  } finally {
    secret.value = ''
    active = undefined
    run.disabled = false
    stop.disabled = true
  }
})
stop.addEventListener('click', () => active?.abort())
