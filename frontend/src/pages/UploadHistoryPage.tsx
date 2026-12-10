import { useEffect, useState } from 'react'
import { isAbortError, listUploads, undoUpload } from '../api/client'
import type { UploadHistoryItem } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import './AdminPage.css'

const uploadDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export default function UploadHistoryPage() {
  const { user } = useAuth()
  const canUndo = user?.role === 'admin'
  const [uploads, setUploads] = useState<UploadHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [undoing, setUndoing] = useState<number | null>(null)
  const [undoError, setUndoError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    listUploads(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setUploads(data)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setLoadError(error instanceof Error ? error.message : 'Could not load upload history.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  async function handleUndo(upload: UploadHistoryItem) {
    const count = `${upload.rows_inserted.toLocaleString()} ${upload.rows_inserted === 1 ? 'row' : 'rows'}`
    if (!window.confirm(`Undo ${upload.filename}? This removes ${count} from the dashboard.`)) return

    setUndoing(upload.id)
    setUndoError('')
    setNotice('')
    try {
      await undoUpload(upload.id)
      setUploads((current) => current.map((item) =>
        item.id === upload.id ? { ...item, status: 'undone' } : item
      ))
      setNotice(`Undid ${upload.filename}. You can now upload a corrected CSV.`)
    } catch (error: unknown) {
      setUndoError(error instanceof Error ? error.message : 'Could not undo the upload.')
    } finally {
      setUndoing(null)
    }
  }

  return (
    <section className="admin-page">
      <h2>Upload history</h2>
      <p className="page-description">
        {canUndo
          ? 'Review CSV uploads across departments and undo a batch to remove its rows from the dashboard.'
          : 'Review CSV uploads and their status for your department.'}
      </p>

      <div className="admin-card">
        {loading && <p role="status">Loading upload history...</p>}
        {loadError && <p role="alert" className="admin-error">{loadError}</p>}
        {undoError && <p role="alert" className="admin-error">{undoError}</p>}
        {notice && <p role="status" className="admin-success">{notice}</p>}
        {!loading && !loadError && uploads.length === 0 && (
          <p role="status">New CSV uploads will appear here.</p>
        )}
        {uploads.length > 0 && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col">Department</th>
                  <th scope="col">Uploaded by</th>
                  <th scope="col">Uploaded at</th>
                  <th scope="col">Rows</th>
                  <th scope="col">Status</th>
                  {canUndo && <th scope="col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {uploads.map((upload) => (
                  <tr key={upload.id}>
                    <th scope="row">{upload.filename}</th>
                    <td>{upload.office_name ?? '—'}</td>
                    <td>{upload.uploader_username ?? '—'}</td>
                    <td><time dateTime={upload.uploaded_at}>{uploadDate.format(new Date(upload.uploaded_at))}</time></td>
                    <td>{upload.rows_inserted.toLocaleString()}</td>
                    <td>{upload.status === 'undone' ? 'Undone' : 'Imported'}</td>
                    {canUndo && (
                      <td>
                        {upload.status === 'completed' && (
                          <button
                            type="button"
                            className="danger"
                            aria-label={`Undo upload ${upload.filename}`}
                            disabled={undoing !== null}
                            onClick={() => handleUndo(upload)}
                          >
                            {undoing === upload.id ? 'Undoing...' : 'Undo upload'}
                          </button>
                        )}
                      </td>
                    )}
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
