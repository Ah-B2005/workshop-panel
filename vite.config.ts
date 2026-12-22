import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/workshop-panel/' : '/',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Hash-only names for code split chunks: a file name never describes what a chunk contains.
        chunkFileNames: 'assets/[hash].js',
      },
    },
  },
})
