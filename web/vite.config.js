import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5180,
    fs: { allow: ['..'] },
    proxy: { '/api': { target: process.env.API_URL || 'http://127.0.0.1:4200', changeOrigin: false } }
  }
});
