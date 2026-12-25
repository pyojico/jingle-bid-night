import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { Gate } from './lib/ui'
import PlayerApp from './player/PlayerApp'

const Screen = lazy(() => import('./screen/Screen'))
const Admin = lazy(() => import('./admin/Admin'))
const Play = lazy(() => import('./play/Play'))

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <Gate>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/screen" element={<Screen />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/test" element={<Play />} />
          <Route path="*" element={<PlayerApp />} />
        </Routes>
      </Suspense>
    </Gate>
  </BrowserRouter>,
)
