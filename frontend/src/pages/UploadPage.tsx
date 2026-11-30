
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, isAbortError, listOffices, uploadCsv } from '../api/client'
import type { Office } from '../api/types'
import { useAuth } from '../auth/AuthContext'

/** CSV upload page with error handling. Every upload belongs to one department. */
export default function UploadPage() {
  const { user } = useAuth()
  // Contributors can only upload for their own department
  const lockedOfficeId = user?.role === 'contributor' ? user.officeId : null

  const [offices, setOffices] = useState<Office[]>([])
  const [officesLoaded, setOfficesLoaded] = useState(false)
  const [selectedOffice, setSelectedOffice] = useState('')

  const [file, setFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [uploading, setUploading] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    listOffices(controller.signal)
      .then((data) => setOffices(data))
      .catch((caught: unknown) => {
        if (controller.signal.aborted || isAbortError(caught)) return
        setIsError(true)
        setMessage('Could not load departments.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setOfficesLoaded(true)
      })
    return () => controller.abort()
  }, [])

  // Contributors always upload to their own department. Admins must choose one;
  // there's no default, so data never lands in a department by accident.
  const officeId = lockedOfficeId !== null
    ? String(lockedOfficeId)
    : offices.some((office) => String(office.id) === selectedOffice)
      ? selectedOffice
      : ''
  const officeName = offices.find((office) => String(office.id) === officeId)?.name

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (!file || !officeId || uploading) return

    setUploading(true)
    setMessage('')
    setIsError(false)

    try {
      const result = await uploadCsv(file, Number(officeId))

      const rows = result.rows_inserted
      setMessage(`Inserted ${rows} ${rows === 1 ? 'row' : 'rows'} for ${officeName ?? 'the department'}.`)
      setFile(null)

      // Clear the file input after successful upload
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    } catch (caught: unknown) {
      setIsError(true)

      if (
        caught instanceof ApiError &&
        caught.status === 404
      ) {
        setMessage(
          'Upload endpoint not found (404). Check that POST /uploads is registered on the backend.'
        )
      } else {
        setMessage(
          caught instanceof Error
            ? caught.message
            : 'Upload failed. Please try again.'
        )
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <section>
      <h2>Upload CSV</h2>

      {officesLoaded && offices.length === 0 && (
        <p role="status">
          There are no departments yet, so there's nowhere to upload to.{' '}
          {user?.role === 'admin'
            ? <Link to="/departments">Add a department</Link>
            : 'Ask an administrator to add one.'}
        </p>
      )}

      <form onSubmit={handleSubmit}>
        <label>
          Department{' '}
          <select
            value={officeId}
            // Contributors see their department but can't change it
            disabled={uploading || lockedOfficeId !== null || offices.length === 0}
            onChange={(event) => setSelectedOffice(event.target.value)}
          >
            {lockedOfficeId === null && (
              <option value="" disabled>
                Choose a department
              </option>
            )}
            {offices.map((office) => (
              <option key={office.id} value={office.id}>
                {office.name}
              </option>
            ))}
          </select>
        </label>{' '}

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="CSV file"
          disabled={uploading}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            setMessage('')
            setIsError(false)
          }}
        />

        <button
          type="submit"
          disabled={!file || !officeId || uploading}
        >
          {uploading ? 'Uploading...' : 'Upload'}
        </button>
      </form>

      {message && (
        <p role={isError ? 'alert' : 'status'}>
          {message}
        </p>
      )}
    </section>
  )
}
