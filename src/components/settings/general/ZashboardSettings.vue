<template>
  <div class="relative flex flex-col text-sm">
    <div class="flex items-center gap-2 px-1">
      <div class="indicator">
        <span
          v-if="panelUpdateAvailable && panelStatus === 'ready'"
          class="indicator-item top-1 -right-1 flex"
        >
          <span class="bg-secondary absolute h-2 w-2 animate-ping rounded-full"></span>
          <span class="bg-secondary h-2 w-2 rounded-full"></span>
        </span>
        <a
          href="https://github.com/wstxwd007/zashboard-sb"
          target="_blank"
          rel="noopener noreferrer"
          class="text-lg font-semibold"
        >
          Zashboard-SB
          <span class="text-sm font-normal opacity-50">
            {{ zashboardVersion }}
            <span
              v-if="commitId"
              class="text-xs"
            >
              {{ commitId }}
            </span>
          </span>
        </a>
      </div>
    </div>

    <ReleaseSettings />
    <StyleSettings />
    <GeneralSettings />
  </div>
</template>

<script setup lang="ts">
import { zashboardVersion } from '@/assembly/version'
import { panelUpdateAvailable, panelStatus } from '@/assembly/release-service'
import ReleaseSettings from './ReleaseSettings.vue'
import GeneralSettings from './GeneralSettings.vue'
import StyleSettings from './StyleSettings.vue'

const commitId = __COMMIT_ID__
</script>
