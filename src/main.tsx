import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './registerSW'
import { preloadCurrentRoute } from './routes/routePrefetch'

// Start the first page's chunk now, in parallel with the shell, so a lazy page does not wait for it.
preloadCurrentRoute()

// A new deploy removes old chunk files; reload once to pick up the new build.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  void import('./utils/lazyWithRetry').then((m) => m.reloadOnceForNewVersion())
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
