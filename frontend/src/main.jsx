
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from 'react-router-dom'

import './index.css'

import App from './App'
import Auth from './pages/Auth'
import Application from './pages/Application'
import Profile from './pages/Profile'
import ProtectedRoute from './components/ProtectedRoute'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>

        {/* Public login and signup page */}
        <Route path="/auth" element={<Auth />} />

        {/* Protected pages */}
        <Route element={<ProtectedRoute />}>

          <Route path="/dashboard" element={<App />} />

          <Route
            path="/application"
            element={<Application />}
          />

          <Route
            path="/profile"
            element={<Profile />}
          />

        </Route>

        {/* Default page */}
        <Route
          path="/"
          element={<Navigate to="/auth" replace />}
        />

        {/* Unknown routes */}
        <Route
          path="*"
          element={<Navigate to="/auth" replace />}
        />

      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
