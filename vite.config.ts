import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base so the build works on GitHub Pages under /VR_BASED_HEART_SURGERY/ and anywhere else.
export default defineConfig({
  base: './',
  resolve: { dedupe: ['three'] },
  plugins: [react(), tailwindcss()],
  build: { chunkSizeWarningLimit: 2000, sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
