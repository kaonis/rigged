import { defineConfig } from 'vite'

// The small build for other pages: src/embed. The game's own build is in vite.config.ts.
export default defineConfig({ base: './', publicDir: false, build: { target: 'es2023', outDir: 'dist-embed', rollupOptions: { input: 'embed.html' }, chunkSizeWarningLimit: 900 }, worker: { format: 'es' } })
