import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { securityHeaders } from './tools/securityHeaders';

// Relative base so the build works on GitHub Pages under /VR_BASED_HEART_SURGERY/ and anywhere else.
// The service worker precaches the whole app (code, heart and body models, controller models) so it
// works offline after the first visit, on the laptop and in the Quest browser.
export default defineConfig({
  base: './',
  resolve: { dedupe: ['three'] },
  plugins: [
    react(), tailwindcss(), securityHeaders(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered in src/main.tsx once the heart is on screen
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'CARDIOVERSE · VR heart simulator', short_name: 'CARDIOVERSE',
        description: 'From the body to inside the beating heart: explore, diagnose and treat, on the laptop and the Meta Quest 3.',
        start_url: './', scope: './', display: 'standalone', background_color: '#f5f5f7', theme_color: '#f5f5f7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,bin,glb,png,webp,svg,woff2,ico,webmanifest}'],
        // the WebXR emulator (a testing tool: only with ?emulate or in development) and its room scenes are ~4.9 MB of
        // scripts no visitor needs; they load on demand instead of being downloaded for offline use on every first visit
        // the XR emulator and the Surgical Suite's people (≈13 MB) are cached when first used, not on install
        globIgnores: ['**/assets/{emulate,office_small,office_large,meeting_room,living_room,music_room}-*.js', '**/models/suite/people/*.glb'],
        runtimeCaching: [{ urlPattern: /\/models\/suite\/people\/[a-z]+\.glb$/, handler: 'CacheFirst', options: { cacheName: 'suite-people', expiration: { maxEntries: 8 }, cacheableResponse: { statuses: [200] } } }],
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        // meshes and pictures rarely change: precache them without the cache-busting query, so the service worker
        // reuses what the page already downloaded instead of fetching ~20 MB a second time
        dontCacheBustURLsMatching: /\.(?:bin|webp|woff2)$/,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 2000, sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
