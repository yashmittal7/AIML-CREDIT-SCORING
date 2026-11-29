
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
import PortalSelect from './pages/PortalSelect'
import AdminLogin from './pages/AdminLogin'
import AdminReview from './pages/AdminReview'
import MyApplications from './pages/MyApplications'
import ManageDocuments from './pages/ManageDocuments'
import LendingOptions from './pages/LendingOptions'

import ProtectedRoute from './components/ProtectedRoute'
import AdminRoute from './components/AdminRoute'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>

        {/* Portal selection */}
        <Route path="/" element={<PortalSelect />} />

        {/* Applicant authentication */}
        <Route path="/auth" element={<Auth />} />

        {/* Admin authentication */}
        <Route path="/admin/login" element={<AdminLogin />} />

        {/* Protected applicant pages */}
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<App />} />
          <Route path="/application" element={<Application />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-applications" element={<MyApplications />} />
          <Route path="/my-applications/:applicationId/documents" element={<ManageDocuments />} />
          <Route path="/lending-options/:applicationId" element={<LendingOptions />} />
        </Route>

        {/* Protected admin pages */}
        <Route element={<AdminRoute />}>
          <Route path="/admin/review" element={<AdminReview />} />
        </Route>

        {/* Unknown routes */}
        <Route path="*" element={<Navigate to="/" replace />} />

      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
