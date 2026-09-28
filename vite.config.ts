import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    target: 'esnext',
    outDir: 'build',
  },
  preview: {
    port: 4173,
    host: '127.0.0.1',
  },
  server: {
    port: 3000,
    // Pinned explicitly: the default resolves to ::1 on some machines, which
    // leaves 127.0.0.1 (the address the docs and tooling use) refusing.
    host: '127.0.0.1',
    proxy: {
      // yt-dlp runs in the Node API, so the browser only ever sees one origin.
      '/api': {
        target: `http://127.0.0.1:${process.env.PORT ?? 3001}`,
        changeOrigin: true,
      },
    },
  },
});
