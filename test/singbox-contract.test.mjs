import test from 'node:test'
import assert from 'node:assert/strict'
import { isSingboxVersion, supportsSingboxCapability, isModePatch } from '../src/assembly/singbox-contract.ts'
import { openSingboxSocket } from '../src/api/singbox-socket.ts'

test('official sing-box version only', () => {
  for (const v of ['sing-box 1.14.4', 'sing-box 1.15.0-beta.1']) assert.ok(isSingboxVersion(v))
  for (const v of ['v1.19.0', 'Mihomo sing-box 1.0', 'honk 1.0', '', null, 'sing-box']) assert.equal(isSingboxVersion(v), false)
})
test('supported 1.14.4 capabilities and fail-closed extensions', () => {
  for (const c of ['modeChange','latencyTest','nodeLatencyTest','connectionsClose','flushFakeIP','flushDNSCache','dnsQuery','traceLogLevel']) assert.ok(supportsSingboxCapability(c))
  for (const c of ['coreUpgrade','configPatch','dashboardUpgrade','syncSettings','proxyProviderUpdate','ruleProviders','runtimeStats','flows','unknown']) assert.equal(supportsSingboxCapability(c), false)
})
test('configuration writes allow mode only', () => {
  assert.ok(isModePatch({mode:'rule'}))
  for (const x of [{},{mode:''},{mode:' '},{mode:4},{tun:{}},{mode:'rule',ipv6:true}]) assert.equal(isModePatch(x), false)
})
class MockSocket {
  static instances = []
  constructor(url) { this.url=url; MockSocket.instances.push(this) }
  close(){this.closed=true}
  frame(data){this.onmessage?.({data})}
  fail(code=1006){this.onclose?.({code})}
}
const runSocketTest = (t, fn) => {
  const original = globalThis.WebSocket
  const set = globalThis.setTimeout, clear = globalThis.clearTimeout
  const timers = new Map(); let seq=0
  globalThis.WebSocket=MockSocket; MockSocket.instances=[]
  globalThis.setTimeout=(cb,delay)=>{timers.set(++seq,{cb,delay});return seq}
  globalThis.clearTimeout=(id)=>timers.delete(id)
  const advance=()=>{const [id,v]=timers.entries().next().value;timers.delete(id);v.cb();return v.delay}
  try { fn({timers,advance,sockets:MockSocket.instances}) } finally {globalThis.WebSocket=original;globalThis.setTimeout=set;globalThis.clearTimeout=clear}
}
test('socket accepts frames, ignores malformed frames, closes without reconnect', t=>runSocketTest(t,({timers,sockets})=>{
  const samples=[];const h=openSingboxSocket('ws://localhost/logs',x=>samples.push(x))
  const s=sockets[0];s.frame('{bad');s.frame('null');s.frame('42');s.frame('{"payload":"one"}');s.frame('{"payload":"two"}')
  assert.equal(samples.length,2);h.close();s.fail();s.frame('{"payload":"late"}');assert.equal(timers.size,0);assert.equal(samples.length,2);assert.ok(s.closed)
}))
test('socket retry limit and backoff',t=>runSocketTest(t,({timers,advance,sockets})=>{
  const h=openSingboxSocket('ws://localhost/traffic',()=>{})
  for(let i=0;i<8;i++){sockets.at(-1).fail();assert.equal(timers.size,1);assert.equal(advance(),Math.min(15000,1000*2**i))}
  sockets.at(-1).fail();assert.equal(timers.size,0);assert.equal(sockets.length,9);h.close()
}))
test('authentication rejection does not reconnect; close cancels pending retry',t=>runSocketTest(t,({timers,sockets})=>{
  let h=openSingboxSocket('ws://localhost/memory',()=>{});sockets.at(-1).fail(4401);assert.equal(timers.size,0);h.close()
  h=openSingboxSocket('ws://localhost/memory',()=>{});sockets.at(-1).fail();assert.equal(timers.size,1);h.close();assert.equal(timers.size,0)
}))
test('valid frame resets backoff',t=>runSocketTest(t,({advance,sockets})=>{
  const h=openSingboxSocket('ws://localhost/connections',()=>{});sockets.at(-1).fail();assert.equal(advance(),1000);sockets.at(-1).fail();assert.equal(advance(),2000);sockets.at(-1).frame('{"connections":[]}');sockets.at(-1).fail();assert.equal(advance(),1000);h.close()
}))
