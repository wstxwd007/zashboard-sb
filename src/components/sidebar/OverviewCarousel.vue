<template>
  <div
    class="sidebar-chart-group base-container flex min-h-0 flex-2 flex-col"
    :data-rows="numberOfChartsInSidebar"
  >
    <div class="sidebar-chart-scroll scrollbar-hidden flex min-h-0 flex-1 flex-col overflow-y-auto"
      tabindex="0"
      :aria-label="$t('numberOfChartsInSidebar')"
      @wheel.capture="scrollCharts">
      <SpeedCharts class="sidebar-chart-row h-(--sidebar-chart-row) shrink-0" />
      <MemoryCharts class="sidebar-chart-row h-(--sidebar-chart-row) shrink-0" />
      <ConnectionsCharts class="sidebar-chart-row h-(--sidebar-chart-row) shrink-0" />
    </div>
  </div>
</template>

<script setup lang="ts">
import ConnectionsCharts from '@/components/overview/ConnectionsCharts.vue'
import MemoryCharts from '@/components/overview/MemoryCharts.vue'
import SpeedCharts from '@/components/overview/SpeedCharts.vue'
import { numberOfChartsInSidebar } from '@/store/settings'
import { chartScrollDelta } from './chart-scroll'

// Canvas chart handlers can consume wheel events. Route vertical wheel input to
// the scroll viewport before it reaches the chart, without blocking browser zoom.
const scrollCharts = (event: WheelEvent) => {
  const viewport = event.currentTarget as HTMLElement
  if (
    event.ctrlKey ||
    event.metaKey ||
    !event.deltaY ||
    viewport.scrollHeight <= viewport.clientHeight
  ) {
    return
  }
  const delta = chartScrollDelta(event.deltaY, event.deltaMode, viewport.clientHeight)
  event.stopPropagation()
  if (event.cancelable) {
    event.preventDefault()
    viewport.scrollTop += delta
  }
}
</script>

<style scoped>
.sidebar-chart-group {
  --sidebar-chart-row: 7.5rem;
}

.sidebar-chart-group[data-rows='1'] {
  max-height: var(--sidebar-chart-row);
}
.sidebar-chart-group[data-rows='2'] {
  max-height: calc(var(--sidebar-chart-row) * 2);
}
.sidebar-chart-group[data-rows='3'] {
  max-height: calc(var(--sidebar-chart-row) * 3);
}

.sidebar-chart-scroll {
  overscroll-behavior-y: contain;
  touch-action: pan-y;
}

.sidebar-chart-row {
  flex: 0 0 var(--sidebar-chart-row);
  min-height: var(--sidebar-chart-row);
  box-sizing: border-box;
}

.sidebar-chart-row + .sidebar-chart-row {
  border-top: 1px solid var(--color-base-border);
}
</style>
