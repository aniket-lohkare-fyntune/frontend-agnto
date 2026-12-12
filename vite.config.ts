import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // Same-origin proxy: no CORS needed and the refresh cookie (path /api/v1/auth) just works.
      proxy: { '/api': { target: env.VITE_API_TARGET ?? 'http://localhost:8080', changeOrigin: true } },
    },
  };
});
