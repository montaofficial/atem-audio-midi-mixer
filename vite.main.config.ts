import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
  resolve: {
    browserField: false,
    conditions: ['node'],
  },
  build: {
    rollupOptions: {
      external: ['midi', 'atem-connection'],
    },
  },
});
