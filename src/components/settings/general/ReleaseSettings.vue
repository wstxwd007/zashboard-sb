<template>
  <div class="settings-section-label">{{ $t('sbReleaseManagement') }}</div>
  <div class="settings-grid p-3 text-sm">
    <div class="flex flex-col gap-2">
      <div class="font-semibold">{{ $t('sbPanelRelease') }}</div>
      <div>{{ $t('sbCurrentVersion') }}: {{ zashboardVersion }}</div>
      <div>{{ $t('sbLatestStable') }}: {{ panelRelease?.version || '-' }}</div>
      <div
        v-if="panelStatus === 'ready'"
        :class="panelUpdateAvailable ? 'text-warning font-semibold' : ''"
      >{{ $t(panelUpdateAvailable ? 'sbReleaseAvailable' : 'sbNoUpdate') }}</div>
      <div
        v-else-if="panelStatus !== 'idle' && panelStatus !== 'ready'"
        :class="panelStatus === 'checking' || panelStatus === 'no-stable' ? 'opacity-70' : 'text-warning'"
      >{{ $t(statusLabel(panelStatus)) }}</div>
      <div
        v-if="panelRelease"
        class="text-xs opacity-70"
      >{{ $t(panelStatus === 'ready' ? 'sbLastChecked' : 'sbCachedVersion') }}: {{ new Date(panelRelease.checkedAt).toLocaleString() }}</div>
      <a
        href="https://github.com/wstxwd007/zashboard-sb/releases"
        target="_blank"
        rel="noopener noreferrer"
        class="link"
      >{{ $t('sbReleaseNotes') }}</a>
      <template v-if="localPanel && panelUpdateAvailable && panelStatus === 'ready' && upgradeState === 'idle'">
        <p class="text-warning">{{ $t('sbUpgradeWarning') }}</p>
        <label class="break-all">{{ $t('sbConfirmURL') }}<br>{{ PANEL_DOWNLOAD }}</label>
        <input
          v-model="confirmedURL"
          class="input input-sm w-full"
          :placeholder="$t('sbConfirmURL')"
          autocomplete="off"
          :disabled="upgradeBusy"
        >
        <label class="flex items-start gap-2">
          <input
            v-model="backupConfirmed"
            type="checkbox"
            class="checkbox checkbox-sm"
            :disabled="upgradeBusy"
          >
          <span>{{ $t('sbConfirmBackup') }}</span>
        </label>
        <button
          class="btn btn-sm"
          :disabled="upgradeBusy || confirmedURL !== PANEL_DOWNLOAD || !backupConfirmed"
          @click="upgrade"
        >{{ $t(upgradeBusy ? 'sbUpgrading' : 'upgradeDashboard') }}</button>
      </template>
      <p v-else-if="!localPanel">{{ $t('sbLocalOnly') }}</p>
      <p
        v-if="upgradePreflightFailed"
        class="text-warning"
      >{{ $t('sbUpgradePreflightFailed') }}</p>
      <p
        v-if="upgradeState === 'uncertain'"
        class="text-error"
      >{{ $t('sbUpgradeUncertain') }}</p>
      <template v-if="upgradeState === 'verified'">
        <p class="text-success">{{ $t('sbUpgradeVerified') }}</p>
        <button
          class="btn btn-sm"
          @click="reload"
        >{{ $t('sbRefreshPanel') }}</button>
      </template>
      <div class="divider my-1"></div>
      <div class="font-semibold">{{ $t('sbCoreRelease') }}</div>
      <div>{{ $t('sbCurrentVersion') }}: {{ version || '-' }}</div>
      <div>{{ $t('sbLatestStable') }}: {{ coreRelease?.version || '-' }}</div>
      <div
        v-if="coreStatus === 'ready' && version"
        :class="coreUpdateAvailable ? 'text-warning font-semibold' : ''"
      >{{ $t(coreUpdateAvailable ? 'sbReleaseAvailable' : 'sbNoUpdate') }}</div>
      <div
        v-else-if="coreStatus !== 'idle' && coreStatus !== 'ready'"
        :class="coreStatus === 'checking' || coreStatus === 'no-stable' ? 'opacity-70' : 'text-warning'"
      >{{ $t(statusLabel(coreStatus)) }}</div>
      <div
        v-if="coreRelease"
        class="text-xs opacity-70"
      >{{ $t(coreStatus === 'ready' ? 'sbLastChecked' : 'sbCachedVersion') }}: {{ new Date(coreRelease.checkedAt).toLocaleString() }}</div>
      <p>{{ $t('sbCoreManual') }}</p>
      <a
        href="https://github.com/SagerNet/sing-box/releases"
        target="_blank"
        rel="noopener noreferrer"
        class="link"
      >{{ $t('sbReleaseNotes') }}</a>
      <button
        class="btn btn-sm"
        :disabled="panelStatus === 'checking' || coreStatus === 'checking' || upgradeBusy"
        @click="checkReleases(true)"
      >{{ $t('sbCheckUpdates') }}</button>
    </div>
  </div>
</template>
<script
  setup
  lang="ts"
>
import { ref, watch } from 'vue'
import { activeBackend } from '@/store/setup'
import { version, zashboardVersion } from '@/assembly/version'
import { PANEL_DOWNLOAD, type ReleaseStatus } from '@/assembly/release-contract'
import { checkReleases, panelRelease, coreRelease, panelStatus, coreStatus, panelUpdateAvailable, coreUpdateAvailable, localPanel, requestPanelUpgrade, upgradeBusy, upgradeState, upgradePreflightFailed } from '@/assembly/release-service'
const statusLabel = (status: ReleaseStatus) => ({
  idle: 'sbChecking', checking: 'sbChecking', ready: 'sbNoUpdate', 'no-stable': 'sbNoStable',
  unavailable: 'sbReleaseUnavailable', 'rate-limited': 'sbRateLimited', error: 'sbCheckFailed',
}[status])
const confirmedURL = ref('')
const backupConfirmed = ref(false)
watch(() => activeBackend.value?.uuid, () => { confirmedURL.value = ''; backupConfirmed.value = false })
const upgrade = async () => {
  try { await requestPanelUpgrade(confirmedURL.value, backupConfirmed.value) }
  catch { /* status is displayed by the service; never retry automatically */ }
  finally { confirmedURL.value = ''; backupConfirmed.value = false }
}
const reload = () => window.location.reload()
</script>
