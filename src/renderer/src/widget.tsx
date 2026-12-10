import '@fontsource-variable/inter'
import '@fontsource-variable/outfit'
import './assets/main.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { MiniWidget } from './components/MiniWidget'

document.documentElement.classList.add('wz-widget-body')
document.body.classList.add('wz-widget-body')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MiniWidget />
  </React.StrictMode>
)
