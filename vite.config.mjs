import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  build: { rollupOptions: { output: { manualChunks(id) {
    if (id.includes('/@fullcalendar/')) return 'calendar-ui'
    if (id.includes('/@js-temporal/')) return 'temporal'
  } } } },
  plugins: [vue(), VitePWA({
    registerType: 'prompt',
    includeAssets: ['icon.svg'],
    manifest: {
      name: 'Smart Planner',
      short_name: 'Planner',
      lang: 'en',
      start_url: './',
      scope: './',
      display: 'standalone',
      theme_color: '#f7f8f3',
      background_color: '#f7f8f3',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    },
    workbox: { navigateFallback: 'index.html', globPatterns: ['**/*.{js,css,html,png,svg}'] },
  })],
})
