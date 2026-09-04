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
        maximumFileSizeToCacheInBytes: 5000000
      },
      manifest: {
        name: 'Staff Archive Scanner',
        short_name: 'StaffArchive',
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
  // ADD THIS NEW RESOLVE BLOCK:
  resolve: {
    dedupe: ['react', 'react-dom']
  }
});