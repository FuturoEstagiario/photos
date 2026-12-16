import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // arquivos carregados depois (como a página escondida) sem nome, só o código
        chunkFileNames: 'assets/[hash].js',
        assetFileNames: (info) =>
          info.names.some((n) => n.startsWith('index'))
            ? 'assets/[name]-[hash][extname]'
            : 'assets/[hash][extname]',
      },
    },
  },
})
