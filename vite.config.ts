import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Production builds use relative paths ("./assets/...", "./data/...") so the
// same files work at any URL, for example https://user.github.io/repo/.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
}));
