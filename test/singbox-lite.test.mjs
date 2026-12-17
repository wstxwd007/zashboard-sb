import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url))
test('globe and external UI font dependencies are removed', () => {
  const pkg = JSON.parse(read('package.json'))
  for (const dep of ['three','@types/three','@fontsource/fira-sans','subsetted-fonts','misans','eventsource-parser','@types/w3c-web-usb']) {
    assert.ok(!(dep in pkg.dependencies) && !(dep in pkg.devDependencies), dep)
  }
  for (const path of ['src/components/overview/earth','src/components/overview/EarthGlobeCard.vue','src/assets/images/earth','src/assets/load-fonts.ts']) assert.equal(exists(path), false, path)
  assert.doesNotMatch(read('src/views/OverviewPage.vue'), /EarthGlobeCard/)
  assert.match(read('src/App.vue'), /font-SystemUI/)
  assert.match(read('src/store/settings.ts'), /allCardTypes.includes\(card\)/)
})
test('removed core controls cannot be mounted', () => {
  for (const path of ['UpgradeCoreModal.vue','UpdateConfigModal.vue','BackendPortsGrid.vue']) assert.equal(exists(`src/components/settings/backend/${path}`), false)
  assert.doesNotMatch(read('src/App.vue'), /UpgradeCoreModal|UpdateConfigModal/)
  assert.doesNotMatch(read('src/helper/backend-actions.ts'), /restartCore|reloadConfigs|upgradeCore|flushSmartWeights/)
  assert.match(read('src/helper/backend-actions.ts'), /flushDNSCache/)
  assert.match(read('src/components/settings/backend/BackendSettings.vue'), /DnsDiagnostics/)
})
test('build workflow is read-only and packaging is gated', () => {
  const workflow=read('.github/workflows/candidate-build.yml')
  assert.match(workflow,/contents: read/)
  assert.match(workflow,/pnpm install --frozen-lockfile/)
  assert.ok(workflow.indexOf('pnpm type-check') < workflow.indexOf('python3 scripts/package-static.py'))
  assert.doesNotMatch(workflow,/contents: write|gh release|docker push|ssh /)
})
