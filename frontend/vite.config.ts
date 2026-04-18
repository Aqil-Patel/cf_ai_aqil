import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // During local dev, Vite runs on :5173 and the Worker on :8787.
    // This proxy forwards /api/* requests to the Worker so the browser
    // sees everything as same-origin (no CORS needed).
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
});
