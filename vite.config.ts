import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { execSync } from 'child_process'
import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { version } from './package.json'

const getGitCommitId = (): string => {
  try {
    const commitMessage = execSync('git log -1 --pretty=%B', { encoding: 'utf8' }).trim()

    if (commitMessage.includes('chore(main): release')) {
      return ''
    }

    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch (error) {
    console.warn('无法获取git commit ID:', error)
    return ''
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __COMMIT_ID__: JSON.stringify(getGitCommitId()),
  },
  base: './',
  plugins: [
    {
      name: 'zashboard-sb-release-marker',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'zashboard-sb-version.json', source: JSON.stringify({ project: 'Zashboard-SB', version }) + '\n' })
      },
    },
    {
      name: 'zashboard-sb-bundle-package-inventory',
      generateBundle(_options, bundle) {
        const packages = new Map<string, { name: string; version: string }>()
        let unresolved = 0
        for (const output of Object.values(bundle)) {
          if (output.type !== 'chunk') continue
          for (const id of Object.keys(output.modules)) {
            const path = id.replace(/\\/g, '/')
            const separator = '/node_modules/'
            const at = path.lastIndexOf(separator)
            if (at < 0) continue
            const tail = path.slice(at + separator.length)
            const parts = tail.split('/')
            const name = parts.slice(0, tail.startsWith('@') ? 2 : 1).join('/')
            try {
              const root = path.slice(0, at + separator.length) + name
              const info = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'))
              if (typeof info.name !== 'string' || typeof info.version !== 'string') throw new Error('Invalid manifest')
              packages.set(`${info.name}@${info.version}`, { name: info.name, version: info.version })
            } catch { unresolved++ }
          }
        }
        this.emitFile({ type: 'asset', fileName: 'zashboard-sb-bundle-packages.json', source: JSON.stringify({ scope: 'main Vite output chunk module IDs; conservative, not CSS/assets, nested worker or complete runtime dependency graph', unresolved, packages: [...packages.values()].sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`)) }, null, 2) + '\n' })
      },
    },
    vue(),
    vueJsx(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon-dark.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,webp,jpg,md}'],
        // The main chunk sits at ~1.75 MiB — under Workbox's 2 MiB default, but not
        // by enough to rely on. Keep the ceiling raised so it can't silently fall out
        // of the precache (and stop working offline) the next time it grows a little.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: 'Zashboard-SB',
        short_name: 'Zashboard-SB',
        description: 'sing-box dashboard',
        theme_color: '#000000',
        icons: [
          {
            src: './pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: './pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: './pwa-maskable-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: './pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
