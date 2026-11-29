import { useMemo, useState, type ReactNode } from 'react'
import { clearCredentials, setCredentials } from '../api/client'
import { AuthContext, type SignedInUser } from './AuthContext'

/** Holds the signed-in user in memory only, so a page refresh signs you out. */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SignedInUser | null>(null)

  const value = useMemo(
    () => ({
      user,
      signIn: (signedIn: SignedInUser, password: string) => {
        setCredentials(signedIn.username, password)
        setUser(signedIn)
      },
      signOut: () => {
        clearCredentials()
        setUser(null)
      },
    }),
    [user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
