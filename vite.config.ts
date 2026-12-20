/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

// https://vite.dev/config/
export default defineConfig({
  // Served from https://<user>.github.io/gym-tracker/
  base: '/gym-tracker/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  plugins: [
    react(),
    VitePWA({
      // A new version waits for the person to tap Update (src/update.ts), so it never reloads mid-workout.
      registerType: 'prompt',
      injectRegister: false,
      // Precache the embedded handwriting font too, so it works offline.
      // pdf.js (~1.8 MB, only for importing a routine from a PDF) is fetched when needed instead.
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff}'],
        globIgnores: ['**/pdf*'],
        // the rest alarm in other apps (M7): shows the pushes the server sends
        importScripts: ['push-sw.js'],
      },
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg'],
      manifest: {
        name: 'Pump',
        short_name: 'Pump',
        description: 'Track the weights you lift, set by set.',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        background_color: '#000000',
        theme_color: '#eef6ff',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    // e2e/ is Playwright's
    include: ['src/**/*.test.ts'],
  },
})
