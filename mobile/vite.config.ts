import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {watch:{ignored:['**/src-tauri/**']}},
  build: {target:'chrome100', assetsInlineLimit:0}
})
