import { Route, Routes } from 'react-router-dom'
import { UPLOAD_ROLES } from './auth/AuthContext'
import AuthProvider from './auth/AuthProvider'
import Layout from './components/Layout'
import RequireAuth from './components/RequireAuth'
import DashboardPage from './pages/DashboardPage'
import DepartmentsPage from './pages/DepartmentsPage'
import LoginPage from './pages/LoginPage'
import UploadHistoryPage from './pages/UploadHistoryPage'
import UploadPage from './pages/UploadPage'
import UsersPage from './pages/UsersPage'

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route
            path="/upload"
            element={
              <RequireAuth roles={UPLOAD_ROLES}>
                <UploadPage />
              </RequireAuth>
            }
          />
          <Route
            path="/upload-history"
            element={
              <RequireAuth roles={UPLOAD_ROLES}>
                <UploadHistoryPage />
              </RequireAuth>
            }
          />
          <Route
            path="/departments"
            element={
              <RequireAuth roles={['admin']}>
                <DepartmentsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/users"
            element={
              <RequireAuth roles={['admin']}>
                <UsersPage />
              </RequireAuth>
            }
          />
        </Route>
      </Routes>
    </AuthProvider>
  )
}
