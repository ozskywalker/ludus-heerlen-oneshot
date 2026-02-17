import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import LudusHeerlen from './ludus-heerlen.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LudusHeerlen />
  </StrictMode>,
)
