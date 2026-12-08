import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/tokens.css'
import './styles/app.css'
import './styles/live.css'
import './styles/product.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root was not found.')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
