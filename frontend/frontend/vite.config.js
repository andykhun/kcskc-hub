import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
        maximumFileSizeToCacheInBytes: 5000000,
        cleanupOutdatedCaches: true, // Deletes yesterday's old files
        clientsClaim: true,          // Takes control of the open tab immediately
        skipWaiting: true,           // Forces the new code to activate instantly
        navigateFallbackDenylist: [/^\/api/],
      },
      manifest: {
        name: 'Staff Archive Scanner',
        short_name: 'StaffArchive',
        orientation: 'portrait',
        description: 'Offline capable QR scanner for attendance',
        theme_color: '#1E2430',
        background_color: '#F6F4EF',
        display: 'standalone',
        icons: [
          {
            src: 'logo192.png',
            sizes: '192x192',
            type: 'image/png'
          }
        ]
      }
    })
  ],
  resolve: {
    dedupe: ['react', 'react-dom']
  },
  // Local development only: forwards /api calls from the Vite dev server to the backend.
  // Has no effect on the production build.
    server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      }
    }
  }
});