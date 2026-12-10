import { useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  createUser,
  deleteUser,
  isAbortError,
  listOffices,
  listUsers,
  updateUser
} from '../api/client'
import type { Office, Role, User, UserChanges } from '../api/types'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, useAuth } from '../auth/AuthContext'
import './AdminPage.css'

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
  const [offices, setOffices] = useState<Office[]>([])

  // Create form
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('viewer')
  // '' means no department
  const [officeId, setOfficeId] = useState('')
  const [creating, setCreating] = useState(false)
  const [createMessage, setCreateMessage] = useState('')
  const [createError, setCreateError] = useState('')

  // Row actions
  const [busyId, setBusyId] = useState<number | null>(null)
  const [rowError, setRowError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([listUsers(controller.signal), listOffices(controller.signal)])
      .then(([userData, officeData]) => {
        setUsers(userData)
        setOffices(officeData)
      })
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
      const created = await createUser({
        username,
        password,
        role,
        office_id: officeId === '' ? null : Number(officeId),
      })
      setUsers((current) =>
        [...current, created].sort((a, b) => a.username.localeCompare(b.username))
      )
      setCreateMessage(`Created ${created.username} (${ROLE_LABELS[created.role]}).`)
      setUsername('')
      setPassword('')
      setRole('viewer')
      setOfficeId('')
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
    <section className="admin-page">
      <h2>Users</h2>
      <p className="page-description">
        Create accounts, assign roles and departments, and manage who can access the dashboard.
      </p>

      {/* Create account */}
      <form className="admin-card" onSubmit={handleCreate}>
        <h3>Create account</h3>

        <div className="admin-form-fields">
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

          <label>
            Department
            <select
              value={officeId}
              // Contributors upload for one department, so they need one
              required={role === 'contributor'}
              disabled={creating}
              onChange={(event) => setOfficeId(event.target.value)}
            >
              <option value="">{role === 'contributor' ? 'Choose a department' : 'None'}</option>
              {offices.map((office) => (
                <option key={office.id} value={office.id}>
                  {office.name}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" disabled={creating}>
            {creating ? 'Creating...' : 'Create account'}
          </button>
        </div>

        <p className="role-hint">
          {ROLE_DESCRIPTIONS[role]}
          {role === 'contributor' && offices.length === 0 && (
            <> · Add a department first on the Departments page</>
          )}
        </p>

        {createMessage && <p role="status" className="admin-success">{createMessage}</p>}
        {createError && <p role="alert" className="admin-error">{createError}</p>}
      </form>

      {/* Existing accounts */}
      <div className="admin-card">
        <h3>Accounts</h3>

        {loading && <p role="status">Loading accounts...</p>}
        {!loading && loadError && <p role="alert" className="admin-error">{loadError}</p>}
        {rowError && <p role="alert" className="admin-error">{rowError}</p>}

        {!loading && !loadError && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Username</th>
                  <th scope="col">Role</th>
                  <th scope="col">Department</th>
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
                      <td>
                        <select
                          aria-label={`Department for ${account.username}`}
                          value={account.office_id ?? ''}
                          disabled={busy}
                          onChange={(event) =>
                            applyChange(account, {
                              office_id: event.target.value === '' ? null : Number(event.target.value),
                            })
                          }
                        >
                          {/* Contributors must keep a department */}
                          {account.role !== 'contributor' && <option value="">None</option>}
                          {offices.map((office) => (
                            <option key={office.id} value={office.id}>
                              {office.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>{account.is_active ? 'Active' : 'Deactivated'}</td>
                      <td>{new Date(account.created_at).toLocaleDateString()}</td>
                      <td>
                        <div className="admin-actions">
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
