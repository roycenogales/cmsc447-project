import { useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  createUser,
  deleteUser,
  isAbortError,
  listUsers,
  updateUser
} from '../api/client'
import type { Role, User, UserChanges } from '../api/types'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, useAuth } from '../auth/AuthContext'
import './UsersPage.css'

const ROLES: Role[] = ['admin', 'contributor', 'viewer']

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return fallback
}

/** Admin page for creating accounts and changing their role, status, or password. */
export default function UsersPage() {
  const { user: currentUser } = useAuth()

  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Create form
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('viewer')
  const [creating, setCreating] = useState(false)
  const [createMessage, setCreateMessage] = useState('')
  const [createError, setCreateError] = useState('')

  // Row actions
  const [busyId, setBusyId] = useState<number | null>(null)
  const [rowError, setRowError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    listUsers(controller.signal)
      .then((data) => setUsers(data))
      .catch((caught: unknown) => {
        if (controller.signal.aborted || isAbortError(caught)) return
        setLoadError(messageFor(caught, 'Could not load accounts.'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [])

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating) return

    setCreating(true)
    setCreateMessage('')
    setCreateError('')

    try {
      const created = await createUser({ username, password, role })
      setUsers((current) =>
        [...current, created].sort((a, b) => a.username.localeCompare(b.username))
      )
      setCreateMessage(`Created ${created.username} (${ROLE_LABELS[created.role]}).`)
      setUsername('')
      setPassword('')
      setRole('viewer')
    } catch (caught: unknown) {
      setCreateError(messageFor(caught, 'Could not create the account.'))
    } finally {
      setCreating(false)
    }
  }

  async function applyChange(target: User, changes: UserChanges) {
    setBusyId(target.id)
    setRowError('')
    try {
      const updated = await updateUser(target.id, changes)
      setUsers((current) => current.map((u) => (u.id === updated.id ? updated : u)))
    } catch (caught: unknown) {
      setRowError(`${target.username}: ${messageFor(caught, 'Could not save the change.')}`)
    } finally {
      setBusyId(null)
    }
  }

  async function handleResetPassword(target: User) {
    const newPassword = window.prompt(`New password for ${target.username} (at least 6 characters):`)
    if (!newPassword) return
    await applyChange(target, { password: newPassword })
  }

  async function handleDelete(target: User) {
    if (!window.confirm(`Delete ${target.username}? This can't be undone.`)) return

    setBusyId(target.id)
    setRowError('')
    try {
      await deleteUser(target.id)
      setUsers((current) => current.filter((u) => u.id !== target.id))
    } catch (caught: unknown) {
      setRowError(`${target.username}: ${messageFor(caught, 'Could not delete the account.')}`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="users-page">
      <h2>Users</h2>
      <p className="users-description">
        Create accounts and choose what each person can do.
      </p>

      {/* Create account */}
      <form className="users-card create-user" onSubmit={handleCreate}>
        <h3>Create account</h3>

        <div className="create-user-fields">
          <label>
            Username
            <input
              type="text"
              autoComplete="off"
              required
              minLength={3}
              maxLength={50}
              pattern="[A-Za-z0-9._\-]+"
              title="Letters, numbers, dots, dashes, and underscores"
              value={username}
              disabled={creating}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>

          <label>
            Password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              maxLength={128}
              value={password}
              disabled={creating}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          <label>
            Role
            <select
              value={role}
              disabled={creating}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              {ROLES.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABELS[option]}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" disabled={creating}>
            {creating ? 'Creating...' : 'Create account'}
          </button>
        </div>

        <p className="role-hint">{ROLE_DESCRIPTIONS[role]}</p>

        {createMessage && <p role="status" className="users-success">{createMessage}</p>}
        {createError && <p role="alert" className="users-error">{createError}</p>}
      </form>

      {/* Existing accounts */}
      <div className="users-card">
        <h3>Accounts</h3>

        {loading && <p role="status">Loading accounts...</p>}
        {!loading && loadError && <p role="alert" className="users-error">{loadError}</p>}
        {rowError && <p role="alert" className="users-error">{rowError}</p>}

        {!loading && !loadError && (
          <div className="users-table-wrap">
            <table className="users-table">
              <thead>
                <tr>
                  <th scope="col">Username</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {users.map((account) => {
                  const isSelf = account.username === currentUser?.username
                  const busy = busyId === account.id

                  return (
                    <tr key={account.id} className={account.is_active ? undefined : 'inactive'}>
                      <th scope="row">
                        {account.username}
                        {isSelf && <span className="you-tag">you</span>}
                      </th>
                      <td>
                        <select
                          aria-label={`Role for ${account.username}`}
                          value={account.role}
                          // Admins can't demote themselves (the backend blocks it too)
                          disabled={busy || isSelf}
                          onChange={(event) =>
                            applyChange(account, { role: event.target.value as Role })
                          }
                        >
                          {ROLES.map((option) => (
                            <option key={option} value={option}>
                              {ROLE_LABELS[option]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>{account.is_active ? 'Active' : 'Deactivated'}</td>
                      <td>{new Date(account.created_at).toLocaleDateString()}</td>
                      <td>
                        <div className="users-actions">
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => applyChange(account, { is_active: !account.is_active })}
                            >
                              {account.is_active ? 'Deactivate' : 'Reactivate'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleResetPassword(account)}
                          >
                            Reset password
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className="danger"
                              disabled={busy}
                              onClick={() => handleDelete(account)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
