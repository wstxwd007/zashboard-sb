import { can } from '@/assembly/backend'
import { showConfirmDialog } from '@/helper/confirm-dialog'
import { i18n } from '@/i18n'
import { flushDNSCache, flushFakeIP } from '@/assembly/config'
import { BACKEND_ITEM_KEYS } from '@/config/settings-items'
import { notifyActionPending, showNotification } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { isSettingHidden } from '@/helper/settings'
import { activeBackend } from '@/store/setup'
import { TrashIcon } from '@heroicons/vue/24/outline'
import { computed, ref, type Component, type Ref } from 'vue'

const k = BACKEND_ITEM_KEYS

export type BackendAction = {
  key: string
  label: string
  icon: Component
  running: boolean
  opensModal: boolean
  run: () => void
}

const isDNSCacheFlushing = ref(false)
const isFakeIPFlushing = ref(false)
const isFakeIPConfirming = ref(false)

const runOnce = async (
  label: string,
  running: Ref<boolean>,
  request: () => Promise<unknown>,
  successMessage: string,
) => {
  if (running.value) return
  running.value = true
  const notifyKey = notifyActionPending(label)
  try {
    await request()
    showNotification({
      key: notifyKey,
      content: successMessage,
      type: 'alert-success',
    })
  } catch (e) {
    notifyRequestError(e, notifyKey)
  } finally {
    running.value = false
  }
}

export const backendActions = computed<BackendAction[]>(() => {
  if (!activeBackend.value) return []

  const actions: BackendAction[] = []

  if (can('flushDNSCache')) {
    actions.push({
      key: k.flushDNSCache,
      label: 'flushDNSCache',
      icon: TrashIcon,
      running: isDNSCacheFlushing.value,
      opensModal: false,
      run: () =>
        runOnce('flushDNSCache', isDNSCacheFlushing, flushDNSCache, 'flushDNSCacheSuccess'),
    })
  }

  if (can('flushFakeIP')) {
    actions.push({
      key: k.flushFakeIP,
      label: 'flushFakeIP',
      icon: TrashIcon,
      running: isFakeIPFlushing.value || isFakeIPConfirming.value,
      opensModal: true,
      run: async () => {
        if (isFakeIPConfirming.value || isFakeIPFlushing.value) return
        const backend = activeBackend.value
        isFakeIPConfirming.value = true
        try {
          const result = await showConfirmDialog({ message: i18n.global.t('sbConfirmFlushFakeIP') })
          if (!result.confirmed || activeBackend.value !== backend || !can('flushFakeIP')) return
          await runOnce('flushFakeIP', isFakeIPFlushing, flushFakeIP, 'flushFakeIPSuccess')
        } finally {
          isFakeIPConfirming.value = false
        }
      },
    })
  }



  return actions
})

export const menuBackendActions = computed(() =>
  backendActions.value.filter((action) => !isSettingHidden(action.key)),
)
