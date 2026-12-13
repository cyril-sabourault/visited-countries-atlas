import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');

  return {
    base: env.VITE_BASE_PATH || './',
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'world-atlas-data': ['world-atlas/countries-50m.json'],
            'd3-cartography': ['d3-geo', 'd3-selection', 'd3-zoom', 'topojson-client'],
            'firebase-auth': ['firebase/app', 'firebase/auth'],
            'firebase-firestore': ['firebase/firestore'],
          },
        },
      },
      chunkSizeWarningLimit: 800,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
    },
  };
});
