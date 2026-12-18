import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { preview } from './tools/preview.ts'

export default defineConfig({
  plugins: [react(), preview()],
  server: { cors: false, watch: { ignored: ['**/src-tauri/**', '**/release/**'] } },
  build: { target: 'es2022' },
})
