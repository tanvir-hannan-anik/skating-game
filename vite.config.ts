import { defineConfig } from 'vite';
import { pwa } from './tools/pwa.ts';
export default defineConfig({
  plugins: [pwa()], worker: { format: 'es' },
  build: { target: ['es2020', 'safari14', 'chrome87'], assetsDir: 'js', rollupOptions: { input: { index: 'index.html', admin: 'admin.html', fitroom: 'fitroom.html' } }, chunkSizeWarningLimit: 1400 },
  server: { host: '127.0.0.1', port: 5199, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:8799', ws: true } } },
});
