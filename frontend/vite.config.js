import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// محليًا: /api ← الخادم على :8000 (بدون CORS). على Vercel: rewrite في vercel.json أو VITE_API_URL.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: process.env.VITE_DEV_API || 'http://localhost:8000', changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, '') } } },
})
