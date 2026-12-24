import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// Relative base so the build works on GitHub Pages under /VR_BASED_HEART_SURGERY/ and anywhere else.
// The service worker precaches the whole app (code, heart and body models, controller models) so it
// works offline after the first visit, on the laptop and in the Quest browser.
export default defineConfig({
  base: './',
  resolve: { dedupe: ['three'] },
  plugins: [
    react(), tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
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
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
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
