<template>
  <div
    v-if="hasVisibleItems"
    class="text-sm"
  >
    <template v-if="isVisibleBackendSwitch">
      <div class="settings-section-label">{{ $t('settingsSectionCurrentBackend') }}</div>
      <div class="settings-grid">
        <SettingItem
          :setting-key="k.backend"
          class="py-3"
        >
          <div class="flex w-full flex-col gap-3">
            <div class="flex items-center gap-2 px-1">
              <div class="indicator">
                <a
                  class="flex cursor-pointer items-center gap-2 font-semibold"
                  :href="coreBrand.url"
                  target="_blank"
                >
                  {{ $t('backend') }}
                  <BackendVersion class="text-sm font-normal" />
                </a>
              </div>
            </div>
            <BackendSwitch :show-actions="false" />
            <div v-if="nativeConnectionsState !== 'idle'" :data-native-connections="nativeConnectionsState" class="px-1 text-xs">
              {{ $t(nativeConnectionLabels[nativeConnectionsState]) }}
              <button v-if="nativeConnectionsState === 'failed'" class="btn btn-xs" @click="startBackendSession()">{{ $t('refresh') }}</button>
            </div>
            <div v-if="nativeMetricsState !== 'idle'" :data-native-metrics="nativeMetricsState" class="flex flex-wrap items-center gap-2 px-1 text-xs">
              <span :class="['fallback', 'failed'].includes(nativeMetricsState) ? 'text-warning' : ''">{{ $t(nativeMetricsLabels[nativeMetricsState]) }}</span>
              <button v-if="['fallback', 'failed'].includes(nativeMetricsState)" class="btn btn-xs" @click="startBackendSession()">{{ $t('refresh') }}</button>
            </div>
          </div>
        </SettingItem>
      </div>
    </template>

    <template v-if="hasVisibleActions">
      <div class="settings-section-label">{{ $t('settingsSectionCoreOperations') }}</div>
      <div class="settings-grid">
        <SettingItem
          v-for="action in backendActions"
          :key="action.key"
          :setting-key="action.key"
        >
          <div class="setting-item-label">{{ $t(action.label) }}</div>
          <button
            class="btn btn-sm min-w-11"
            :disabled="action.running"
            :aria-label="$t(action.label)"
            @click="action.run()"
          >
            <span
              v-if="action.running"
              class="loading loading-spinner h-4 w-4"
            ></span>
            <component
              :is="action.icon"
              v-else
              class="h-4 w-4"
            />
          </button>
        </SettingItem>
      </div>
    </template>

    <template v-if="showDnsDiagnostics">
      <div class="settings-section-label">{{ $t('settingsSectionDiagnostics') }}</div>
      <div class="settings-grid">
        <SettingItem
          :setting-key="k.DNSQuery"
          class="py-3"
        >
          <DnsDiagnostics />
        </SettingItem>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { can } from '@/assembly/backend'
import { nativeConnectionsState } from '@/assembly/connections'
import { nativeMetricsState } from '@/assembly/driver/native-metrics'
import { startBackendSession } from '@/assembly/session'
import { coreBrand } from '@/assembly/version'
import BackendVersion from '@/components/common/BackendVersion.vue'
import BackendSwitch from '@/components/settings/backend/BackendSwitch.vue'
import DnsDiagnostics from '@/components/settings/backend/DnsDiagnostics.vue'
import SettingItem from '@/components/settings/SettingItem.vue'
import { backendActions } from '@/helper/backend-actions'
import { useIsSettingVisible } from '@/composables/use-setting-visibility'
import { isSettingVisible } from '@/helper/settings'
import { BACKEND_ITEM_KEYS } from '@/config/settings-items'
import { computed } from 'vue'

const nativeMetricsLabels = { idle: 'sbNativeMetricsPreview', connecting: 'sbNativeConnecting', retrying: 'sbNativeRetrying', connected: 'sbNativeConnected', fallback: 'sbNativeFallback', failed: 'sbNativeFailed' } as const
const nativeConnectionLabels = { idle: 'sbNativeConnectionsPreview', connecting: 'sbNativeConnecting', retrying: 'sbNativeRetrying', connected: 'sbNativeConnectionsConnected', failed: 'sbNativeConnectionsFailed' } as const
const k = BACKEND_ITEM_KEYS
const isVisibleBackendSwitch = useIsSettingVisible(k.backend)
const isVisibleDnsQuery = useIsSettingVisible(k.DNSQuery)
const hasVisibleActions = computed(() =>
  backendActions.value.some((action) => isSettingVisible(action.key)),
)
const showDnsDiagnostics = computed(() => isVisibleDnsQuery.value && can('dnsQuery'))
const hasVisibleItems = computed(() =>
  isVisibleBackendSwitch.value || hasVisibleActions.value || showDnsDiagnostics.value,
)
</script>
