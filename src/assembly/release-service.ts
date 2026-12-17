import { computed, ref } from 'vue'
import { activeBackend } from '@/store/setup'
import { getUrlFromBackend } from '@/helper/utils'
import { version, zashboardVersion } from './version'
import { isSingboxVersion } from './singbox-contract'
import { PANEL_DOWNLOAD, executeNativeUpgrade, fetchStableRelease, releaseFresh, sameLocalPanel, stableVersion, updateAvailable, type Release, type ReleaseStatus } from './release-contract'

type Kind = 'panel' | 'core'
const key = (kind: Kind) => `zashboard-sb/releases/v1/${kind}`
const cached = (kind: Kind): Release | null => {
  try {
    const r = JSON.parse(localStorage.getItem(key(kind)) || 'null') as Release | null
    return r && stableVersion(r.version) && Number.isFinite(r.checkedAt) ? r : null
  } catch { return null }
}
const panel = ref<Release | null>(cached('panel'))
const core = ref<Release | null>(cached('core'))
export const panelRelease = panel
export const coreRelease = core
export const panelStatus = ref<ReleaseStatus>('idle')
export const coreStatus = ref<ReleaseStatus>('idle')
export const panelUpdateAvailable = computed(() => !!panel.value && updateAvailable(zashboardVersion.value, panel.value.version))
export const coreUpdateAvailable = computed(() => !!core.value && updateAvailable(version.value, core.value.version))
const tasks: Partial<Record<Kind, Promise<void>>> = {}
const attempted: Partial<Record<Kind, number>> = {}
export const checkRelease = (kind: Kind, force = false): Promise<void> => {
  const result = kind === 'panel' ? panel : core
  const status = kind === 'panel' ? panelStatus : coreStatus
  if (tasks[kind]) return tasks[kind]!
  if (!force && status.value === 'idle' && releaseFresh(result.value, Date.now())) { status.value = 'ready'; return Promise.resolve() }
  if (!force && status.value === 'ready' && releaseFresh(result.value, Date.now())) return Promise.resolve()
  if (!force && Date.now() - (attempted[kind] || 0) < 60 * 60 * 1000) return Promise.resolve()
  attempted[kind] = Date.now()
  status.value = 'checking'
  const task = (async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    try {
      const response = await fetchStableRelease(kind === 'panel', controller.signal)
      status.value = response.status
      if (response.status === 'ready') {
        result.value = response.release
        try { localStorage.setItem(key(kind), JSON.stringify(response.release)) } catch { /* cache is optional */ }
      } else if (response.status === 'no-stable') {
        result.value = null
        try { localStorage.removeItem(key(kind)) } catch { /* cache is optional */ }
      }
    } catch { status.value = 'error' } finally { clearTimeout(timer) }
  })().finally(() => { delete tasks[kind] })
  tasks[kind] = task
  return task
}
export const checkReleases = (force = false) => Promise.all([checkRelease('panel', force), checkRelease('core', force)])
export const localPanel = computed(() => activeBackend.value?.type === 'clash' && !!activeBackend.value?.password && sameLocalPanel(getUrlFromBackend(activeBackend.value), window.location.href))
export const upgradeBusy = ref(false)
export const upgradeState = ref<'idle' | 'verified' | 'uncertain'>('idle')
export const upgradePreflightFailed = ref(false)
export const requestPanelUpgrade = async (confirmedURL: string, backupConfirmed: boolean): Promise<void> => {
  upgradePreflightFailed.value = false
  if (upgradeBusy.value || upgradeState.value === 'uncertain') throw new Error('Upgrade already pending or outcome uncertain')
  const backend = activeBackend.value
  if (!backend || !backend.password || !isSingboxVersion(version.value) || !localPanel.value || confirmedURL !== PANEL_DOWNLOAD || !backupConfirmed || !panelUpdateAvailable.value || panelStatus.value !== 'ready' || !releaseFresh(panel.value, Date.now())) { upgradePreflightFailed.value = true; throw new Error('Upgrade prerequisites not met') }
  const target = panel.value!.version
  const base = getUrlFromBackend(backend)
  const secret = backend.password
  upgradeBusy.value = true
  upgradeState.value = 'idle'
  let dispatched = false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120000)
  try {
    // Recheck the public release immediately before the destructive request.
    await checkRelease('panel', true)
    const currentBackend = activeBackend.value
    if (panelStatus.value !== 'ready' || panel.value?.version !== target || !currentBackend || currentBackend.type !== 'clash' || currentBackend.uuid !== backend.uuid || getUrlFromBackend(currentBackend) !== base || currentBackend.password !== secret) throw new Error('Release or backend changed; recheck before upgrade')
    // Explicit snapshot; no global Axios interceptor or external credentials.
    dispatched = true
    await executeNativeUpgrade(base, secret, target, controller.signal)
    upgradeState.value = 'verified'
    // Do not clear other applications' caches or localStorage.
    if ('serviceWorker' in navigator) {
      try { const reg = await navigator.serviceWorker.getRegistration('/ui/'); if (reg?.scope === `${location.origin}/ui/`) await reg.update() } catch { /* user can refresh manually */ }
    }
  } catch (error) { if (dispatched) upgradeState.value = 'uncertain'; else upgradePreflightFailed.value = true; throw error } finally { clearTimeout(timer); upgradeBusy.value = false }
}
