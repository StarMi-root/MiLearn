import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works on GitHub Pages under any repository path.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    // Local development: run `npm run dev:server` in another terminal.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: false,
      },
    },
  },
  build: {
    target: 'es2019',
    chunkSizeWarningLimit: 1400,
  },
});
