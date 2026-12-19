<template>
  <div
    class="relative flex size-full flex-col overflow-hidden"
    :style="!isConnectionCard && padding"
  >
    <div v-if="nativeConnectionsState !== 'idle'" :data-native-connections="nativeConnectionsState" class="px-3 py-1 text-xs" :class="nativeConnectionsState === 'failed' ? 'text-warning' : 'text-base-content/60'">
      {{ $t(nativeConnectionLabels[nativeConnectionsState]) }}
      <button v-if="nativeConnectionsState === 'failed'" class="btn btn-xs" @click="startBackendSession()">{{ $t('refresh') }}</button>
    </div>
    <template v-if="isConnectionCard">
      <ConnectionCardList />
    </template>
    <template v-else>
      <ConnectionCtrl />
      <ConnectionTable />
    </template>
    <ConnectionDetails />
  </div>
</template>

<script setup lang="ts">
import { nativeConnectionsState } from '@/assembly/connections'
import { startBackendSession } from '@/assembly/session'
import { setConnectionGeoIPEnabled } from '@/api/connection-geoip'
import ConnectionCardList from '@/components/connections/ConnectionCardList.vue'
import ConnectionDetails from '@/components/connections/ConnectionDetails.vue'
import ConnectionTable from '@/components/connections/ConnectionTable.vue'
import ConnectionCtrl from '@/components/controls/ConnectionCtrl.tsx'
import { usePaddingForViews } from '@/composables/use-padding-for-views'
import { CONNECTIONS_TABLE_ACCESSOR_KEY } from '@/constant'
import { connectionCardGroupKey } from '@/store/connections'
import { connectionCardLines, connectionTableColumns, isConnectionCard } from '@/store/settings'
import { computed, onScopeDispose, watch } from 'vue'

const nativeConnectionLabels = { idle: 'sbNativeConnectionsPreview', connecting: 'sbNativeConnecting', retrying: 'sbNativeRetrying', connected: 'sbNativeConnectionsConnected', failed: 'sbNativeConnectionsFailed' } as const

const { padding } = usePaddingForViews({
  offsetTop: 0,
  offsetBottom: 0,
})

const isGeoIPVisible = computed(() =>
  isConnectionCard.value
    ? connectionCardGroupKey.value === CONNECTIONS_TABLE_ACCESSOR_KEY.GeoIP ||
      connectionCardLines.value.some((line) => line.includes(CONNECTIONS_TABLE_ACCESSOR_KEY.GeoIP))
    : connectionTableColumns.value.includes(CONNECTIONS_TABLE_ACCESSOR_KEY.GeoIP),
)

watch(isGeoIPVisible, setConnectionGeoIPEnabled, { immediate: true })
onScopeDispose(() => setConnectionGeoIPEnabled(false))
</script>

<style>
.vjs-tree {
  font-family:
    NotoEmoji,
    Monaco,
    Menlo,
    Consolas,
    Bitstream Vera Sans Mono,
    monospace;
}
.vjs-tree-node.is-highlight,
.vjs-tree-node:hover {
  background-color: var(--color-base-200);
}
</style>
