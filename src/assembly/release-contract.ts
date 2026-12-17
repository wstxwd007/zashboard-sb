export const PANEL_REPO = 'wstxwd007/zashboard-sb'
export const CORE_REPO = 'SagerNet/sing-box'
export const PANEL_DOWNLOAD = `https://github.com/${PANEL_REPO}/releases/latest/download/dist.zip`
export const CHECK_TTL = 24 * 60 * 60 * 1000
export type Release = { version: string; checkedAt: number }
export type ReleaseStatus = 'idle' | 'checking' | 'ready' | 'no-stable' | 'unavailable' | 'rate-limited' | 'error'
export type ReleaseResult = { status: 'ready'; release: Release } | { status: 'no-stable' | 'unavailable' | 'rate-limited' | 'error' }

// A latest-release 404 alone cannot distinguish a private repo from no stable release.
// Probe only the fixed repository endpoint, without authentication, to disambiguate.
export const fetchStableRelease = async (panel: boolean, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<ReleaseResult> => {
  const repo = panel ? PANEL_REPO : CORE_REPO
  const url = `https://api.github.com/repos/${repo}`
  const options: RequestInit = { credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal, headers: { Accept: 'application/vnd.github+json' } }
  const rateLimited = (r: Response) => r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.has('retry-after')))
  try {
    const response = await fetcher(`${url}/releases/latest`, options)
    if (rateLimited(response)) return { status: 'rate-limited' }
    if (response.status === 404) {
      const metadata = await fetcher(url, options)
      if (rateLimited(metadata)) return { status: 'rate-limited' }
      if (metadata.status === 404 || metadata.status === 401 || metadata.status === 403) return { status: 'unavailable' }
      if (!metadata.ok) return { status: 'error' }
      const info = await metadata.json()
      return { status: info?.private === false && typeof info.full_name === 'string' && info.full_name.toLowerCase() === repo.toLowerCase() ? 'no-stable' : 'unavailable' }
    }
    if (response.status === 401 || response.status === 403) return { status: 'unavailable' }
    if (!response.ok) return { status: 'error' }
    return { status: 'ready', release: { version: readStableRelease(await response.json(), panel), checkedAt: Date.now() } }
  } catch { return { status: 'error' } }
}

// Stable release comparison, including currently installed prereleases.
const parse = (value: string) => {
  const m = /^(?:sing-box\s+)?v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value.trim())
  if (!m) return null
  const numbers = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (!numbers.every(Number.isSafeInteger)) return null
  return { numbers, pre: m[4] || '' }
}
export const stableVersion = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const v = parse(value)
  return v && !v.pre ? v.numbers.join('.') : null
}
export const updateAvailable = (current: string, latest: string): boolean => {
  const a = parse(current), b = parse(latest)
  if (!a || !b || b.pre) return false
  for (let i = 0; i < 3; i++) {
    if (a.numbers[i] !== b.numbers[i]) return a.numbers[i]! < b.numbers[i]!
  }
  return !!a.pre
}
export const readStableRelease = (data: unknown, panel: boolean): string => {
  if (!data || typeof data !== 'object') throw new Error('Invalid release response')
  const r = data as Record<string, unknown>
  const version = stableVersion(r.tag_name)
  if (!version || r.draft !== false || r.prerelease !== false) throw new Error('Not a stable release')
  if (panel && (!Array.isArray(r.assets) || !['dist.zip', 'dist.zip.sha256', 'release-manifest.json'].every(name => r.assets instanceof Array && r.assets.some((a: unknown) => !!a && typeof a === 'object' && (a as Record<string, unknown>).name === name)))) throw new Error('Release assets incomplete')
  return version
}
export const sameLocalPanel = (backend: string, page: string): boolean => {
  try {
    const a = new URL(backend), b = new URL(page)
    return ['http:', 'https:'].includes(a.protocol) && a.origin === b.origin && a.pathname === '/' && !a.username && !a.password && !a.search && !a.hash && b.pathname === '/ui/'
  } catch { return false }
}
export const releaseFresh = (entry: Release | null, now: number): boolean => !!entry && !!stableVersion(entry.version) && Number.isFinite(entry.checkedAt) && entry.checkedAt <= now && now - entry.checkedAt < CHECK_TTL

// The caller must verify same-origin backend, current release and operator approval first.
export const executeNativeUpgrade = async (
  base: string, secret: string, target: string, signal: AbortSignal, fetcher: typeof fetch = fetch,
): Promise<void> => {
  const response = await fetcher(`${base.replace(/\/$/, '')}/upgrade/ui`, {
    method: 'POST', headers: { Authorization: `Bearer ${secret}` }, credentials: 'omit', redirect: 'error', cache: 'no-store', signal,
  })
  if (!response.ok || (await response.json()).status !== 'ok') throw new Error(`Upgrade not confirmed: HTTP ${response.status}`)
  const marker = await fetcher(new URL(`/ui/zashboard-sb-version.json?t=${Date.now()}`, base), {
    credentials: 'omit', redirect: 'error', cache: 'no-store', signal,
  })
  if (!marker.ok) throw new Error('Installed version not verified')
  const installed = await marker.json()
  if (installed.project !== 'Zashboard-SB' || installed.version !== target) throw new Error('Installed version not verified')
}
