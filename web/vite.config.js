import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL('./index.html', import.meta.url)),
        dashboardPreview: fileURLToPath(new URL('./preview/dashboard/index.html', import.meta.url)),
        dashboardV2: fileURLToPath(new URL('./preview/dashboard-v2/index.html', import.meta.url)),
        dashboardV3: fileURLToPath(new URL('./preview/dashboard-v3/index.html', import.meta.url)),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
