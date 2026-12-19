import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = `http://127.0.0.1:${process.env.PORT ?? 8787}`;

export default defineConfig({
  cacheDir: process.env.PORT === '8797' ? 'node_modules/.vite-qwen' : undefined,
  plugins: [react(), tailwindcss()],
  // Loaded only when a design is imported. Prepared up front, or the dev server reloads the page at that moment.
  optimizeDeps: { include: ['pdfjs-dist'] },
  server: {
    port: 5173,
    // Same-origin /api in development, like CloudFront routes /api/* to API Gateway in AWS.
    proxy: { '/api': api, '/media': api },
  },
  // `npm run preview` + VS Code port forwarding (dev tunnels) shares the app on a public HTTPS link.
  preview: { port: 4173, allowedHosts: ['.devtunnels.ms'] },
  build: { sourcemap: true },
});
