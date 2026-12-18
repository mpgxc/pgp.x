import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // Mesma origem em dev: o cookie de sessão SameSite=Strict funciona sem CORS.
    proxy: { '/v1': 'http://localhost:3000' },
  },
  build: {
    target: 'es2022',
    // Evita scripts/estilos inline para respeitar a CSP de produção.
    assetsInlineLimit: 0,
  },
});
