import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { benchApi } from './bench/api.mjs'

export default defineConfig({
  plugins: [react(), tailwindcss(), benchApi()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
