<template>
  <div class="flex w-full flex-col gap-3">
    <div class="flex w-full flex-wrap items-center gap-3">
      <div class="setting-item-label max-sm:w-full max-sm:flex-none">
        {{ $t('DNSQuery') }}
      </div>
      <form
        class="join ml-auto w-96 max-w-full max-sm:w-full"
        @submit.prevent="query"
      >
        <TextInput
          v-model="form.name"
          class="join-item min-w-0 flex-1"
          placeholder="Domain Name"
          :clearable="true"
          :menus="dnsQueryNameHistory"
          :menus-deleteable="true"
          @update:menus="updateDnsQueryNameHistory"
        />
        <TextInput
          v-model="form.type"
          class="join-item w-20"
          placeholder="Type"
          :menus="['A', 'AAAA', 'HTTPS']"
        />
        <button
          type="submit"
          class="btn join-item btn-sm"
          :aria-label="$t('DNSQuery')"
        >
          <MagnifyingGlassIcon class="h-4 w-4" />
        </button>
      </form>
    </div>
    <div
      v-if="resultList?.length"
      class="bg-base-200/30 max-h-96 overflow-y-auto rounded-sm"
    >
      <div
        v-for="(item, index) in resultList"
        :key="`${item.name}-${item.type}-${item.data}-${index}`"
        class="border-base-300/30 flex items-center justify-between gap-4 p-2 not-last:border-b"
      >
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="bg-base-200 text-base-content/70 rounded-full px-2 py-0.5 text-[11px]">
              {{ getDnsTypeLabel(item.type) }}
            </span>
            <span class="text-base-content truncate text-sm">
              {{ item.name }}
            </span>
          </div>
          <div class="text-base-content/50 mt-1 text-xs">TTL {{ item.TTL }}</div>
        </div>
        <div class="text-base-content max-w-[50%] text-right text-sm leading-5 break-all">
          {{ item.data }}
        </div>
      </div>
    </div>
    <div
      v-if="geo?.status === 'resolved'"
      class="text-base-content/70 flex flex-wrap gap-x-3 gap-y-1 text-xs"
    >
      <span>{{ $t('sbDnsGeoFor') }} {{ geo.ip }}</span>
      <div
        v-if="geo.info.country"
        class="mr-3 flex items-center gap-1"
      >
        <MapPinIcon class="h-4 w-4 shrink-0" />
        <template v-if="geo.info.city && geo.info.city !== geo.info.country">
          {{ geo.info.city }},
        </template>
        <template v-else-if="geo.info.region && geo.info.region !== geo.info.country">
          {{ geo.info.region }},
        </template>
        {{ geo.info.country }}
      </div>
      <div class="flex items-center gap-1">
        <ServerIcon class="h-4 w-4 shrink-0" />
        {{ geo.info.organization }}
      </div>
    </div>
    <div
      v-else-if="geo?.status === 'non-public'"
      class="text-base-content/60 text-xs"
    >
      {{ $t('sbDnsGeoNonPublic') }}
    </div>
    <div
      v-else-if="geo?.status === 'unavailable'"
      class="text-base-content/60 text-xs"
    >
      {{ $t('sbDnsGeoUnavailable') }} ({{ geo.ip }})
    </div>
  </div>
</template>

<script lang="ts" setup>
import { queryDNS } from '@/assembly/config'
import { getIPInfo, type IPInfo } from '@/api/geoip'
import { lookupDnsGeo, type DnsGeoResult } from '@/helper/dns-query-geoip'
import { IPInfoAPI } from '@/store/settings'
import { activeBackend } from '@/store/setup'
import { notifyRequestError } from '@/helper/request-error'
import { useStorage } from '@/composables/use-storage'
import type { DNSQuery } from '@/types'
import { MagnifyingGlassIcon, MapPinIcon, ServerIcon } from '@heroicons/vue/24/outline'
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import TextInput from '../../common/TextInput.vue'

const DNS_TYPE_LABELS: Record<number, string> = {
  1: 'A',
  5: 'CNAME',
  28: 'AAAA',
  65: 'HTTPS',
}

const form = reactive({
  name: 'www.google.com',
  type: 'A',
})
const geo = ref<DnsGeoResult<IPInfo> | null>(null)
let generation = 0
let geoController: AbortController | undefined
const invalidate = () => {
  generation++
  geoController?.abort()
  geoController = undefined
  geo.value = null
  resultList.value = []
}
const resultList = ref<DNSQuery['Answer']>([])
watch(activeBackend, invalidate, { flush: 'sync' })
onBeforeUnmount(invalidate)
const dnsQueryNameHistory = useStorage<string[]>('cache/dns-query-name-history', [])
const getDnsTypeLabel = (type: number) => DNS_TYPE_LABELS[type] ?? `TYPE ${type}`
const updateDnsQueryNameHistory = (history: string[]) => {
  dnsQueryNameHistory.value = history
}

const saveQueryName = (name: string) => {
  const queryName = name.trim()

  if (!queryName) {
    return
  }

  const nextHistory = dnsQueryNameHistory.value.filter((item) => item !== queryName)

  nextHistory.unshift(queryName)
  dnsQueryNameHistory.value = nextHistory.slice(0, 8)
}

const query = async () => {
  invalidate()
  const ticket = generation
  const backend = activeBackend.value
  const params = { name: form.name.trim(), type: form.type.trim().toUpperCase() }
  const api = IPInfoAPI.value
  const isCurrent = () => ticket === generation && activeBackend.value === backend
  saveQueryName(params.name)

  let data: DNSQuery
  try {
    data = await queryDNS(params)
  } catch (e) {
    if (isCurrent()) notifyRequestError(e)
    return
  }
  if (!isCurrent()) return
  resultList.value = data.Answer ?? []

  // The addresses and TTLs are already displayed. GeoIP enrichment is optional.
  const controller = new AbortController()
  geoController = controller
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const result = await lookupDnsGeo(resultList.value, ip =>
      getIPInfo(ip, api, controller.signal),
    )
    if (isCurrent()) geo.value = result
  } finally {
    clearTimeout(timer)
    if (geoController === controller) geoController = undefined
  }
}
</script>
