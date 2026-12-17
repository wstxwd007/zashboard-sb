import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stableVersion, updateAvailable, readStableRelease, sameLocalPanel, releaseFresh, CHECK_TTL, PANEL_DOWNLOAD, executeNativeUpgrade, fetchStableRelease } from '../src/assembly/release-contract.ts'
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
test('stable version comparison is numeric and prereleases do not become update targets', () => {
  assert.equal(stableVersion('v1.15.0'), '1.15.0')
  assert.equal(stableVersion('v1.15.0-rc.1'), null)
  assert.equal(updateAvailable('sing-box 1.14.4','1.15.0'), true)
  assert.equal(updateAvailable('sing-box 1.14.10','1.14.9'), false)
  assert.equal(updateAvailable('1.0.0-rc.1','1.0.0'), true)
  assert.equal(updateAvailable('1.14.4','1.15.0-beta.1'), false)
  assert.equal(updateAvailable('unknown','1.15.0'), false)
})
test('stable panel release must include all expected assets', () => {
  const good = {tag_name:'v1.0.0',draft:false,prerelease:false,assets:['dist.zip','dist.zip.sha256','release-manifest.json'].map(name=>({name}))}
  assert.equal(readStableRelease(good,true),'1.0.0')
  for(const r of [{...good,prerelease:true},{...good,draft:true},{...good,assets:[]},{...good,tag_name:'v1.0.0-rc.1'}]) assert.throws(()=>readStableRelease(r,true))
  assert.equal(readStableRelease({...good,assets:[]},false),'1.0.0')
})
test('native UI update is limited to own backend and canonical path', () => {
  const base='http://127.0.0.1:9090'
  assert.ok(sameLocalPanel(base,`${base}/ui/#/settings`))
  for(const p of ['https://example.com/ui/',`${base}/other/`,`${base}/ui2/`]) assert.equal(sameLocalPanel(base,p),false)
  assert.equal(sameLocalPanel(`${base}/proxy`,`${base}/ui/`),false)
  assert.equal(PANEL_DOWNLOAD,'https://github.com/wstxwd007/zashboard-sb/releases/latest/download/dist.zip')
})
test('release cache expires and rejects future time',()=>{
  const r={version:'1.0.0',checkedAt:100}
  assert.ok(releaseFresh(r,100+CHECK_TTL-1))
  assert.equal(releaseFresh(r,100+CHECK_TTL),false)
  assert.equal(releaseFresh(r,99),false)
})
test('native update requires explicit URL and backup, has no core upgrade or automatic retry',()=>{
  const s=read('src/assembly/release-service.ts')
  assert.match(s,/confirmedURL !== PANEL_DOWNLOAD/)
  assert.match(s,/!backupConfirmed/)
  assert.match(s,/upgradeState.value === 'uncertain'/)
  assert.match(s,/executeNativeUpgrade/)
  assert.match(read('src/assembly/release-contract.ts'),/credentials: 'omit'/)
  assert.match(read('src/assembly/release-contract.ts'),/installed.version !== target/)
  assert.doesNotMatch(s,/\/upgrade['"`]/)
  assert.doesNotMatch(read('src/components/settings/general/GeneralSettings.vue'),/autoUpgradeDashboard/)
})

test('native upgrade verifies installed release and sends credentials only to the local API', async () => {
  const calls = []
  const signal = new AbortController().signal
  const mock = async (url, options) => {
    calls.push({url: String(url), options})
    return new Response(JSON.stringify(calls.length === 1 ? {status:'ok'} : {project:'Zashboard-SB',version:'1.0.0'}))
  }
  await executeNativeUpgrade('http://127.0.0.1:9090','fixture-secret','1.0.0',signal,mock)
  assert.equal(calls.length,2)
  assert.equal(calls[0].url,'http://127.0.0.1:9090/upgrade/ui')
  assert.equal(calls[0].options.method,'POST')
  assert.equal(calls[0].options.headers.Authorization,'Bearer fixture-secret')
  assert.ok(calls[1].url.startsWith('http://127.0.0.1:9090/ui/zashboard-sb-version.json?'))
  assert.equal(calls[1].options.headers,undefined)
  assert.ok(calls.every(c=>c.options.credentials==='omit' && c.options.redirect==='error'))
})
test('failed HTTP or wrong version does not report native upgrade success or retry', async () => {
  const signal=new AbortController().signal
  let count=0
  await assert.rejects(executeNativeUpgrade('http://127.0.0.1:9090','fixture-secret','1.0.0',signal,async()=>{count++;return new Response('{}',{status:500})}))
  assert.equal(count,1)
  count=0
  await assert.rejects(executeNativeUpgrade('http://127.0.0.1:9090','fixture-secret','1.0.0',signal,async()=>{count++;return new Response(JSON.stringify(count===1?{status:'ok'}:{project:'Zashboard-SB',version:'0.9.0'}))}))
  assert.equal(count,2)
})

const signal = new AbortController().signal
const response = (status, data = {}, headers = {}) => new Response(JSON.stringify(data), {status, headers})
test('latest 404 distinguishes public repository without stable release from inaccessible repository', async () => {
  for (const [meta, expected] of [[response(200,{private:false,full_name:'wstxwd007/zashboard-sb'}),'no-stable'],[response(404),'unavailable'],[response(200,{private:true,full_name:'wstxwd007/zashboard-sb'}),'unavailable'],[response(500),'error']]) {
    const calls = []
    const result = await fetchStableRelease(true, signal, async (url, opts) => {
      calls.push(String(url)); assert.equal(opts.credentials,'omit'); assert.equal(opts.headers.Authorization,undefined)
      return calls.length === 1 ? response(404) : meta
    })
    assert.equal(result.status,expected)
    assert.deepEqual(calls,['https://api.github.com/repos/wstxwd007/zashboard-sb/releases/latest','https://api.github.com/repos/wstxwd007/zashboard-sb'])
  }
})
test('release errors distinguish rate limit, access denial, invalid release and network failure', async () => {
  for (const [r, status] of [[response(429),'rate-limited'],[response(403,{}, {'x-ratelimit-remaining':'0'}),'rate-limited'],[response(403),'unavailable'],[response(500),'error'],[response(200,{tag_name:'v1.0.0-rc.2',draft:false,prerelease:true}),'error']]) {
    assert.equal((await fetchStableRelease(true,signal,async()=>r)).status,status)
  }
  assert.equal((await fetchStableRelease(false,signal,async()=>{throw new Error('network')})).status,'error')
})
test('stable release result is normalized and panel requires expected assets', async () => {
  const data={tag_name:'v1.0.0',draft:false,prerelease:false,assets:[]}
  const core=await fetchStableRelease(false,signal,async()=>response(200,data))
  assert.equal(core.status,'ready'); assert.equal(core.release.version,'1.0.0')
  assert.equal((await fetchStableRelease(true,signal,async()=>response(200,data))).status,'error')
})
