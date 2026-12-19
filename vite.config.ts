import { defineConfig } from 'vite';

// Relative base so the same build works on GitHub Pages (/elle-butterfly-effect/) and locally.
export default defineConfig({
  base: './',
  server: { port: 5174, host: '127.0.0.1' },
  preview: { port: 4174, host: '127.0.0.1' },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 800,
  },
});
