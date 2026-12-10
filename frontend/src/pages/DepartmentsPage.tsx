import { useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  createOffice,
  deleteOffice,
  isAbortError,
  listOffices,
  renameOffice
} from '../api/client'
import type { Office } from '../api/types'
import './AdminPage.css'

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return fallback
}

const byName = (a: Office, b: Office) => a.name.localeCompare(b.name)

/** Admin page for adding, renaming, and removing departments. */
export default function DepartmentsPage() {
  const [offices, setOffices] = useState<Office[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createMessage, setCreateMessage] = useState('')
  const [createError, setCreateError] = useState('')

  const [busyId, setBusyId] = useState<number | null>(null)
  const [rowError, setRowError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    listOffices(controller.signal)
      .then((data) => setOffices(data))
      .catch((caught: unknown) => {
        if (controller.signal.aborted || isAbortError(caught)) return
        setLoadError(messageFor(caught, 'Could not load departments.'))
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
      const created = await createOffice(name)
      setOffices((current) => [...current, created].sort(byName))
      setCreateMessage(`Added ${created.name}.`)
      setName('')
    } catch (caught: unknown) {
      setCreateError(messageFor(caught, 'Could not add the department.'))
    } finally {
      setCreating(false)
    }
  }

  async function handleRename(office: Office) {
    const newName = window.prompt(`New name for ${office.name}:`, office.name)?.trim()
    if (!newName || newName === office.name) return

    setBusyId(office.id)
    setRowError('')
    try {
      const renamed = await renameOffice(office.id, newName)
      setOffices((current) =>
        current.map((o) => (o.id === renamed.id ? renamed : o)).sort(byName)
      )
    } catch (caught: unknown) {
      setRowError(`${office.name}: ${messageFor(caught, 'Could not rename the department.')}`)
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(office: Office) {
    if (!window.confirm(`Delete ${office.name}?`)) return

    setBusyId(office.id)
    setRowError('')
    try {
      await deleteOffice(office.id)
      setOffices((current) => current.filter((o) => o.id !== office.id))
    } catch (caught: unknown) {
      setRowError(`${office.name}: ${messageFor(caught, 'Could not delete the department.')}`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="admin-page">
      <h2>Departments</h2>
      <p className="page-description">
        Add, rename, or remove reporting departments. Contributors can view and upload data for
        their own department.
      </p>

      {/* Add department */}
      <form className="admin-card" onSubmit={handleCreate}>
        <h3>Add department</h3>

        <div className="admin-form-fields">
          <label>
            Name
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              disabled={creating}
              onChange={(event) => setName(event.target.value)}
            />
          </label>

          <button type="submit" disabled={creating}>
            {creating ? 'Adding...' : 'Add department'}
          </button>
        </div>

        {createMessage && <p role="status" className="admin-success">{createMessage}</p>}
        {createError && <p role="alert" className="admin-error">{createError}</p>}
      </form>

      {/* Existing departments */}
      <div className="admin-card">
        <h3>All departments</h3>

        {loading && <p role="status">Loading departments...</p>}
        {!loading && loadError && <p role="alert" className="admin-error">{loadError}</p>}
        {rowError && <p role="alert" className="admin-error">{rowError}</p>}
        {!loading && !loadError && offices.length === 0 && (
          <p role="status">No departments yet. Add one above.</p>
        )}

        {!loading && !loadError && offices.length > 0 && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {offices.map((office) => (
                  <tr key={office.id}>
                    <th scope="row">{office.name}</th>
                    <td>
                      <div className="admin-actions">
                        <button
                          type="button"
                          disabled={busyId === office.id}
                          onClick={() => handleRename(office)}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className="danger"
                          disabled={busyId === office.id}
                          onClick={() => handleDelete(office)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
