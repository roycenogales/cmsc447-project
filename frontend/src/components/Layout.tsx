import { NavLink, Outlet } from 'react-router-dom'
import { ROLE_LABELS, UPLOAD_ROLES, useAuth } from '../auth/AuthContext'
import UmbcLogo from './UmbcLogo'

export default function Layout() {
  const { user, signOut } = useAuth()

  return (
    <div className="layout">
      <header className="header">
        <h1 className="brand">
          <UmbcLogo />
          Retriever Essentials Dashboard
        </h1>
        <nav>
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          {/* Only show pages the signed-in role can use */}
          {user && UPLOAD_ROLES.includes(user.role) && (
            <>
              <NavLink to="/upload">Upload</NavLink>
              <NavLink to="/upload-history">Upload history</NavLink>
            </>
          )}
          {user?.role === 'admin' && <NavLink to="/users">Users</NavLink>}
          {user?.role === 'admin' && <NavLink to="/departments">Departments</NavLink>}
        </nav>
        {user && (
          <span className="current-user">
            {user.username}
            <span className="current-role">{ROLE_LABELS[user.role]}</span>
          </span>
        )}
        <button type="button" onClick={signOut}>
          Sign out
        </button>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
