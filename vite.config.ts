import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { entries: ['index.html'] },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-three': ['three', '@react-three/fiber', '@react-three/drei'],
          'vendor-gsap': ['gsap', 'lenis'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
  server: { port: 5173, strictPort: true },
});
