import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    // This stops the scanner library from loading a second copy of React
    // which is what causes that "reading useRef of null" white screen crash.
    dedupe: ['react', 'react-dom']
  }
})