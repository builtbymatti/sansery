import { defineConfig } from 'vite'
export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    chunkSizeWarningLimit: mode === 'standalone' ? 5500 : 500,
    target: 'es2022',
    assetsInlineLimit: mode === 'standalone' ? 10000000 : 4096,
    outDir: mode === 'standalone' ? 'dist/offline' : 'dist',
  },
  worker: { format: 'iife' },
}))
