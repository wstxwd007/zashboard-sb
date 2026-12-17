import { showNotification } from '@/helper/notification'
import { getUrlFromBackend } from '@/helper/utils'
import { activeBackend, activeUuid, backendManagerView, openBackendManager } from '@/store/setup'
import axios, { AxiosError } from 'axios'
import { nextTick } from 'vue'
axios.interceptors.request.use((config) => {
  const backend = activeBackend.value
  if (backend?.type === 'native') {
    if (!config.url || !/^https?:\/\//i.test(config.url)) throw new Error('Clash request unavailable for Native backend')
    delete config.headers['Authorization']
    return config
  }
  if (backend) {
    config.baseURL = getUrlFromBackend(backend)
    if (backend.password) config.headers['Authorization'] = 'Bearer ' + backend.password
    else delete config.headers['Authorization']
  }
  return config
})
axios.interceptors.response.use(null, (error: AxiosError) => {
  const backend = activeBackend.value
  if (error.response?.status === 401 && backend && activeUuid.value && error.config?.baseURL === getUrlFromBackend(backend)) {
    const uuid = activeUuid.value
    if (!(backendManagerView.value?.mode === 'edit' && backendManagerView.value.uuid === uuid)) {
      openBackendManager({ mode: 'edit', uuid })
      nextTick(() => showNotification({ content: 'unauthorizedTip' }))
    }
  }
  return Promise.reject(error)
})
