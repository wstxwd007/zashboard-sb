<template>
  <div class="flex flex-col gap-3">
    <label class="text-sm">API</label>
    <SelectInput data-backend-api-type class="select select-sm w-full" :model-value="model.type"
      :options="[{ value: 'clash', label: 'Clash / Hybrid' }, { value: 'native', label: 'Native API' }]"
      @update:model-value="setBackendType($event as Backend['type'])" />
    <p v-if="model.type === 'native'" class="text-xs text-base-content/65">{{ $t('sbNativeOnlyHelp') }}</p>
    <div class="flex gap-2">
      <div class="flex w-24 flex-none flex-col gap-1">
        <label class="text-sm">{{ $t('protocol') }}</label>
        <SelectInput
          class="select select-sm w-full"
          v-model="model.protocol"
          :options="[
            { value: 'http', label: 'HTTP' },
            { value: 'https', label: 'HTTPS' },
          ]"
        />
      </div>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <label class="text-sm">{{ $t('host') }}</label>
        <TextInput
          class="w-full"
          name="username"
          autocomplete="username"
          v-model="model.host"
          placeholder="127.0.0.1"
        />
      </div>
      <div class="flex w-20 flex-none flex-col gap-1">
        <label class="text-sm">{{ $t('port') }}</label>
        <TextInput
          class="w-full"
          name="backend-port"
          v-model="model.port"
          :placeholder="model.type === 'native' ? '9091' : '9090'"
        />
      </div>
    </div>

    <div class="flex flex-col gap-1">
      <label class="flex items-center gap-1 text-sm">
        <span>{{ $t('secondaryPath') }} ({{ $t('optional') }})</span>
        <span
          class="tooltip flex-none"
          :data-tip="$t('secondaryPathTip')"
        >
          <QuestionMarkCircleIcon class="h-4 w-4" />
        </span>
      </label>
      <TextInput
        class="w-full"
        v-model="model.secondaryPath"
      />
    </div>
    <div class="flex flex-col gap-1">
      <label class="text-sm">{{ $t('label') }}</label>
      <TextInput
        class="w-full"
        v-model="model.label"
      />
    </div>

    <div class="flex flex-col gap-1">
      <label class="text-sm">{{ $t('password') }}</label>
      <input
        type="password"
        class="input input-sm w-full"
        autocomplete="current-password"
        name="backend-secret"
        v-model="model.password"
      />
    </div>
    <div v-if="model.type === 'clash'" class="border-base-border flex flex-col gap-2 border-t pt-3">
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" class="checkbox checkbox-sm" :checked="!!model.nativeMetrics"
          @change="toggleNativeMetrics(($event.target as HTMLInputElement).checked)" />
        {{ $t('sbNativeMetricsPreview') }}
      </label>
      <template v-if="model.nativeMetrics">
        <p class="text-base-content/65 text-xs">{{ $t('sbNativeMetricsHelp') }}</p>
        <label class="text-sm">{{ $t('sbNativeEndpoint') }}</label>
        <TextInput class="w-full" v-model="model.nativeMetrics.endpoint" placeholder="http://127.0.0.1:9091" />
        <label class="text-sm">{{ $t('sbNativeSecret') }}</label>
        <input type="password" class="input input-sm w-full" autocomplete="off" v-model="model.nativeMetrics.secret" />
        <label class="flex items-start gap-2 text-xs">
          <input type="checkbox" required class="checkbox checkbox-sm" v-model="model.nativeMetrics.paired" />
          {{ $t('sbNativePairConfirm') }}
        </label>
        <p v-if="!pairingReady(model)" role="status" class="text-warning text-xs">
          {{ $t('sbNativePairRequired') }}
        </p>
        <label class="flex items-start gap-2 text-xs">
          <input type="checkbox" class="checkbox checkbox-sm" v-model="model.nativeMetrics.connections" />
          {{ $t('sbNativeConnectionsPreview') }}
        </label>
        <label class="flex items-start gap-2 text-xs">
          <input type="checkbox" class="checkbox checkbox-sm" v-model="model.nativeMetrics.logs" />
          {{ $t('sbNativeLogsPreview') }}
        </label>
        <label class="flex items-start gap-2 text-xs">
          <input type="checkbox" class="checkbox checkbox-sm" v-model="model.nativeMetrics.proxies" />
          {{ $t('sbNativeProxiesPreview') }}
        </label>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import SelectInput from '@/components/common/SelectInput.vue'
import { pairingReady } from '@/helper/backend-pairing'
import TextInput from '@/components/common/TextInput.vue'
import type { Backend } from '@/types'
import { QuestionMarkCircleIcon } from '@heroicons/vue/24/outline'
const model = defineModel<Omit<Backend, 'uuid'>>({ required: true })
const setBackendType = (type: Backend['type']) => {
  if (model.value.type === type) return
  model.value.type = type
  model.value.port = type === 'native' ? '9091' : '9090'
  model.value.password = ''
  model.value.secondaryPath = ''
  delete model.value.nativeMetrics
  if (type === 'native') model.value.nativeSchema = 1
  else delete model.value.nativeSchema
}
const toggleNativeMetrics = (enabled: boolean) => {
  if (enabled) model.value.nativeMetrics = { endpoint: '', secret: '', paired: false }
  else delete model.value.nativeMetrics
}
</script>
