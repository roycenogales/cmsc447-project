import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, login } from '../api/client'
import { UPLOAD_ROLES, useAuth } from '../auth/AuthContext'
import retriever from '../assets/umbc-retriever-stethoscope.png'
import UmbcLogo from '../components/UmbcLogo'
import './MascotForm.css'

/** Sign-in form. Uploaders go to the upload page, view-only users to the dashboard. */
export default function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submitting) return

    setSubmitting(true)
    setError('')

    try {
      const result = await login(username, password)
      signIn(
        { username: result.username, role: result.role, officeId: result.office_id },
        password
      )
      navigate(UPLOAD_ROLES.includes(result.role) ? '/upload' : '/', { replace: true })
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        setError('Wrong username or password.')
      } else if (caught instanceof ApiError) {
        setError(`Login failed (${caught.status}): ${caught.message}`)
      } else {
        // fetch itself throws (TypeError) when the backend is down
        setError('Could not reach the server. Is the backend running?')
      }
      setSubmitting(false)
    }
  }

  return (
    <div className="mascot-page">
      <div className="mascot-art">
        <img
          src={retriever}
          alt="UMBC Retriever mascot wearing a stethoscope"
          width={1254}
          height={1254}
        />
      </div>
      <form className="mascot-form" onSubmit={handleSubmit}>
        <h1 className="brand">
          <UmbcLogo />
          Retriever Essentials Dashboard
        </h1>
        <h2>Sign in</h2>

        <label>
          Username
          <input
            type="text"
            autoComplete="username"
            required
            value={username}
            disabled={submitting}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>

        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={submitting}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        <button type="submit" disabled={submitting}>
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>

        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </form>
    </div>
  )
}
