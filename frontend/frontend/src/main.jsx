import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App.jsx'

// Check for a new version as soon as the app opens.
// With registerType: 'autoUpdate' in vite.config.js, the app reloads itself into
// the new version, so users never have to clear their cache after a deploy.
registerSW({ immediate: true })

// If the page still asks for a file from an old deploy (which no longer exists),
// reload once to pick up the new version instead of showing a white screen.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  if (!sessionStorage.getItem('reloadedForUpdate')) {
    sessionStorage.setItem('reloadedForUpdate', '1')
    window.location.reload()
  }
})
// Clear the flag once the page loads successfully, so this can work again next deploy.
window.addEventListener('load', () => sessionStorage.removeItem('reloadedForUpdate'))

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)