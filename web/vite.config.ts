import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A porta vem de ./scripts/subir.sh (--port <porta desta cópia> --strictPort).
export default defineConfig({
  plugins: [react()],
})
