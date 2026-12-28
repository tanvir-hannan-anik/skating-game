import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'es2022', assetsDir: 'js', chunkSizeWarningLimit: 1400 },
  server: { host: '127.0.0.1', port: 5199, strictPort: true, proxy: { '/api': 'http://127.0.0.1:8799' } },
});
