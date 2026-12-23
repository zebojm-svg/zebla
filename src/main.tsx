import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './zebo-design-system.css'
import './index.css'
import App from './App.tsx'
import { installProtokoll, logProtokoll, protokollOn } from './lib/protokoll'

if (protokollOn()) {
  installProtokoll()
  logProtokoll('start', `Seite geladen · ${location.pathname} · Fenster ${window.innerWidth}×${window.innerHeight}, Zoom ${Math.round(window.devicePixelRatio * 100)}%`)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
