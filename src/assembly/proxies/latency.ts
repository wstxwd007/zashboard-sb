import { can } from '@/assembly/backend'
import { driver } from '@/assembly/driver'
import { nativeProxies } from '@/assembly/driver/native-proxies'
import { IPV6_TEST_URL, NOT_CONNECTED, PROXY_TYPE, SPEEDTEST_MODE } from '@/constant'
import { isProxyGroup } from '@/helper'
import { showNotification } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { i18n } from '@/i18n'
import { independentLatencyTest, IPv6test, speedtestMode, speedtestTimeout } from '@/store/settings'
import pLimit from 'p-limit'
import { activeBackend } from '@/store/setup'
import { normalizeTestResult, type TestTicket } from './latency-results'
import { fetchProxies } from './actions'
import {
  dashboardLatencyResults,
  getNowProxyNodeName,
  getProviderNameByProxy,
  getTestUrl,
  IPv6Map,
  isLatencyTestable,
  proxyGroupList,
  proxyMap,
  speedtestUrlWithDefault,
} from './state'

const testNodeLatency = (proxyName: string, url: string, timeout: number) => {
  const providerName = getProviderNameByProxy(proxyName)

  if (providerName) {
    return driver().proxies.testProviderNode(providerName, proxyName, url, timeout)
  }

  return driver().proxies.testNode(proxyName, url, timeout)
}

const latencyTestForSingle = async (now: string, url: string, timeout: number) => {
  const backend = activeBackend.value

  if (IPv6test.value) {
    try {
      const delay = await testNodeLatency(now, IPV6_TEST_URL, 2000)
      if (activeBackend.value === backend) IPv6Map.value[now] = delay > NOT_CONNECTED
    } catch {
      if (activeBackend.value === backend) IPv6Map.value[now] = false
    }
  }

  if (activeBackend.value !== backend) throw new Error('Backend changed')
  return await testNodeLatency(now, url, timeout)
}

const getNameForNotification = (name: string, url: string) => {
  if (independentLatencyTest.value && can('independentLatency')) {
    return `${name}\n@${url}`
  }

  return name
}

const isTimeout = (error: unknown) => {
  const e = error as { code?: string; response?: { status?: number } } | undefined
  return e?.code === 'ECONNABORTED' || e?.code === 'ETIMEDOUT' ||
    e?.response?.status === 408 || e?.response?.status === 504
}

const runNodeTest = async (ticket: TestTicket, url: string, timeout: number) => {
  if (!dashboardLatencyResults.isCurrent(ticket)) return undefined
  const backend = activeBackend.value
  let result
  try {
    result = normalizeTestResult(await latencyTestForSingle(ticket.name, url, timeout))
  } catch (error) {
    result = normalizeTestResult(0, isTimeout(error))
  }
  if (activeBackend.value !== backend || !dashboardLatencyResults.finish(ticket, result)) return undefined
  return result
}

const requestNativeTest = async (name: string) => {
  const backend = activeBackend.value
  try {
    const native = nativeProxies()
    if (!native) throw new Error('Native proxy session unavailable')
    await native.requestTest(name)
    if (activeBackend.value === backend) showNotification({ content: 'sbNativeTestRequested', type: 'alert-info' })
  } catch (error) {
    if (activeBackend.value === backend) notifyRequestError(error)
  }
}

export const proxyLatencyTest = async (
  proxyName: string,
  url = speedtestUrlWithDefault.value,
  timeout = speedtestTimeout.value,
) => {
  if (!can('latencyTest')) return
  const backend = activeBackend.value
  if (backend?.type === 'native') return requestNativeTest(proxyName)
  const ticket = dashboardLatencyResults.begin(getNowProxyNodeName(proxyName))
  const result = await runNodeTest(ticket, url, timeout)
  if (activeBackend.value !== backend || !dashboardLatencyResults.isCurrent(ticket)) return
  if (result && result.status !== 'success') {
    showNotification({
      content: 'testFailedTip',
      params: { name: getNameForNotification(proxyName, url) },
      type: 'alert-error',
    })
  }
  await fetchProxies().catch(() => {})
}

const TIP_KEY = 'testLatencyOneByOneWithTip'
const limiter = pLimit(5)

const testLatencyOneByOneWithTip = async (
  tipName: string,
  nodes: string[],
  url = speedtestUrlWithDefault.value,
) => {
  const backend = activeBackend.value
  const tickets = [...new Set(nodes.map(getNowProxyNodeName))].map(dashboardLatencyResults.begin)
  const total = tickets.length
  let testDone = 0
  let testFailed = 0

  await Promise.allSettled(
    tickets.map((ticket) =>
      limiter(async () => {
        if (activeBackend.value !== backend) return
        const result = await runNodeTest(ticket, url, Math.min(2000, speedtestTimeout.value))
        if (activeBackend.value !== backend) return
        if (!result) return
        if (result.status !== 'success') testFailed++
        testDone++
        showNotification({
          content: 'testFinishedTip',
          key: TIP_KEY + tipName,
          params: {
            name: getNameForNotification(tipName, url),
            total: total.toString(),
            number: testDone.toString(),
          },
          type: 'alert-info',
          timeout: 0,
        })
      }),
    ),
  )

  if (activeBackend.value !== backend) return
  await fetchProxies().catch(() => {})
  if (activeBackend.value !== backend) return

  showNotification({
    content: 'testFinishedResultTip',
    key: TIP_KEY + tipName,
    params: {
      name: getNameForNotification(tipName, url),
      total: testDone.toString(),
      success: `${testDone - testFailed}`,
      failed: `${testFailed}`,
    },
    type: testFailed ? 'alert-warning' : 'alert-success',
    timeout: 3000,
  })
}

export const proxyGroupLatencyTest = async (proxyGroupName: string) => {
  if (!can('latencyTest')) return

  const backend = activeBackend.value
  const proxyNode = proxyMap.value[proxyGroupName]
  if (!proxyNode) return
  if (backend?.type === 'native') return requestNativeTest(proxyGroupName)
  const all = (proxyNode.all ?? []).filter(isLatencyTestable)
  const url = getTestUrl(proxyGroupName)

  if (
    speedtestMode.value === SPEEDTEST_MODE.DASHBOARD &&
    can('nodeLatencyTest') &&
    [PROXY_TYPE.Selector, PROXY_TYPE.LoadBalance, PROXY_TYPE.Smart].includes(
      proxyNode.type.toLowerCase() as PROXY_TYPE,
    )
  ) {
    return testLatencyOneByOneWithTip(proxyGroupName, all, url)
  }

  const timeout = Math.max(5000, speedtestTimeout.value)

  if (IPv6test.value) {
    try {
      const ipv6LatencyResult = await driver().proxies.testGroup(
        proxyGroupName,
        IPV6_TEST_URL,
        timeout,
      )

      if (activeBackend.value !== backend) return
      all?.forEach((name) => {
        IPv6Map.value[getNowProxyNodeName(name)] = ipv6LatencyResult[name] > NOT_CONNECTED
      })
    } catch {
      if (activeBackend.value !== backend) return
      all?.forEach((name) => {
        IPv6Map.value[getNowProxyNodeName(name)] = false
      })
    }
  }
  if (activeBackend.value !== backend) return
  const tickets = all.map((name) => ({ name, ticket: dashboardLatencyResults.begin(getNowProxyNodeName(name)) }))
  let response: Record<string, number>
  try {
    response = await driver().proxies.testGroup(proxyGroupName, url, timeout)
  } catch (e) {
    if (activeBackend.value === backend) notifyRequestError(e)
    return
  }
  if (activeBackend.value !== backend) return
  let testFailed = 0
  for (const { name, ticket } of tickets) {
    const result = normalizeTestResult(response[name] ?? response[ticket.name])
    if (result.status !== 'success') testFailed++
    // A group can select a different outbound during the test. Do not attribute
    // its group result to a leaf unless it still resolves to the original leaf.
    if (getNowProxyNodeName(name) === ticket.name) dashboardLatencyResults.finish(ticket, result)
  }
  await fetchProxies().catch(() => {})
  if (activeBackend.value !== backend) return
  const total = all.length

  showNotification({
    content: 'testFinishedResultTip',
    key: TIP_KEY + proxyGroupName,
    params: {
      name: getNameForNotification(proxyGroupName, url),
      total: total.toString(),
      success: `${total - testFailed}`,
      failed: `${testFailed}`,
    },
    type: testFailed ? 'alert-warning' : 'alert-success',
    timeout: 3000,
  })
}

export const allProxiesLatencyTest = async () => {
  if (!can('latencyTest')) return
  if (activeBackend.value?.type === 'native') {
    const session = nativeProxies()
    if (!session || session.testing()) return
    const name = i18n.global.t('all')
    const key = TIP_KEY + 'native-all'
    try {
      const result = await session.testAll((done, total) => {
        if (session !== nativeProxies()) return
        showNotification({
          key, content: 'testFinishedTip', type: 'alert-info', timeout: 3000,
          params: { name, number: String(done), total: String(total) },
        })
      })
      if (session !== nativeProxies()) return
      if (!result) {
        showNotification({ key, content: 'sbNativeTestInterrupted', type: 'alert-warning' })
        return
      }
      showNotification({
        key, content: 'testFinishedResultTip',
        type: result.failed ? 'alert-warning' : 'alert-success',
        params: { name, total: String(result.total), success: String(result.success), failed: String(result.failed) },
      })
    } catch (error) {
      if (session === nativeProxies()) notifyRequestError(error)
    }
    return
  }

  if ((independentLatencyTest.value && can('independentLatency')) || !can('nodeLatencyTest')) {
    const limit = pLimit(3)

    return await Promise.all(
      proxyGroupList.value.map((proxyGroupName) =>
        limit(async () => {
          await proxyGroupLatencyTest(proxyGroupName)
        }),
      ),
    )
  }

  const proxyNode = Object.keys(proxyMap.value).filter(
    (proxy) => !isProxyGroup(proxy) && isLatencyTestable(proxy),
  )

  return testLatencyOneByOneWithTip(i18n.global.t('all'), proxyNode)
}
