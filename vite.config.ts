import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  optimizeDeps: { entries: ['index.html'] },
  build: {
    target: 'es2022',
    manifest: !isSsrBuild,
    modulePreload: isSsrBuild
      ? false
      : {
          resolveDependencies: (_url, deps) =>
            deps.filter(dep => !dep.includes('vendor-three') && !dep.includes('vendor-supabase')),
        },
    rollupOptions: isSsrBuild
      ? undefined
      : {
          output: {
            manualChunks(id) {
              if (!id.includes('node_modules')) return;
              if (id.includes('three') || id.includes('@react-three')) return 'vendor-three';
              if (id.includes('@supabase')) return 'vendor-supabase';
              if (id.includes('gsap')) return 'vendor-gsap';
              if (id.includes('react-dom') || id.includes('react-router') || id.includes('/react/')) return 'vendor-react';
            },
          },
        },
  },
  server: {
    port: process.env.FIGMA ? Number(process.env.PORT) : 5173,
    host: process.env.FIGMA ? (process.env.FIGMA_DEV_SERVER_HOST || '0.0.0.0') : undefined,
    strictPort: true,
  },
}));
