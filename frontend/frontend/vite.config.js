import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // This tells the plugin to cache all your HTML, JS, CSS, and images
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}']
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
            src: 'logo192.png', // Make sure this exists in your public folder!
            sizes: '192x192',
            type: 'image/png'
          }
        ]
      }
    })
  ]
});