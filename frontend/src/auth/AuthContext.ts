import { createContext, useContext } from 'react'
import type { Role } from '../api/types'

export interface SignedInUser {
  username: string
  role: Role
  /** Department id; contributors always have one. */
  officeId: number | null
}

export interface AuthState {
  /** The signed-in user, or null when signed out. */
  user: SignedInUser | null
  /** Remember the user and send their credentials with every API request. */
  signIn: (user: SignedInUser, password: string) => void
  signOut: () => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}

/** Display names for each account level. */
export const ROLE_LABELS: Record<Role, string> = {
  admin: 'System Administrator',
  contributor: 'Department Contributor',
  viewer: 'University Leadership',
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: 'View and download metrics, and manage accounts, departments, and uploads',
  contributor: 'View metrics and upload CSVs for their department',
  viewer: 'View the dashboard and download filtered CSV reports',
}

/** Roles allowed to upload data. */
export const UPLOAD_ROLES: Role[] = ['admin', 'contributor']

/** Roles allowed to download CSV reports. */
export const EXPORT_ROLES: Role[] = ['admin', 'viewer']
