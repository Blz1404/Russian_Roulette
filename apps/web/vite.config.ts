import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  envDir: path.resolve(__dirname, '../..'),
  server: {
    port: 5173,
    open: false,
    watch: {
      // Prevent Windows/OneDrive EBUSY lock crashes when dropping new assets into public/assets/
      ignored: ['**/public/assets/**'],
    },
  },
});
