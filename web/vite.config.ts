import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative addresses, so the page works in any folder of any plain web host.
export default defineConfig({ base: './', build: { target: 'es2023', rollupOptions: { input: ['index.html', '2027.html', 'kalixronia.html'] }, chunkSizeWarningLimit: 900 }, plugins: [react()], worker: { format: 'es' } })
