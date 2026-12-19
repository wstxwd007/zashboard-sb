<template>
  <div
    class="h-full overflow-x-hidden overflow-y-auto"
    :style="padding"
  >
    <OverviewCtrl />
    <div v-if="nativeMetricsState === 'retrying'" role="status" class="text-warning px-3 py-2 text-sm">{{ $t('sbNativeRetrying') }}</div>
    <div v-if="nativeMetricsState === 'failed'" role="alert" class="text-warning px-3 py-2 text-sm">{{ $t('sbNativeFailed') }}</div>
    <div class="flex flex-col gap-3 p-3">
      <component
        v-for="item in visibleCards"
        :key="item.card"
        :is="cardComponents[item.card]"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { nativeMetricsState } from '@/assembly/driver/native-metrics'
import OverviewCtrl from '@/components/controls/OverviewCtrl.vue'
import ChartsCard from '@/components/overview/ChartsCard.vue'
import ConnectionHistory from '@/components/overview/ConnectionHistory.vue'
import NetworkCard from '@/components/overview/NetworkCard.vue'
import TopologyCharts from '@/components/overview/TopologyCharts.vue'
import { usePaddingForViews } from '@/composables/use-padding-for-views'
import { overviewCardOrder } from '@/store/settings'
import type { Component } from 'vue'
import { computed } from 'vue'

const { padding } = usePaddingForViews({
  offsetTop: 0,
  offsetBottom: 0,
})
const visibleCards = computed(() => {
  return overviewCardOrder.value.filter((card) => card.visible && card.card in cardComponents)
})

const cardComponents: Record<string, Component> = {
  ChartsCard,
  NetworkCard,
  TopologyCharts,
  ConnectionHistory,
}
</script>
