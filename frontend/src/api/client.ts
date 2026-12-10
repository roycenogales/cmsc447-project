import type {
  LoginResponse,
  NewUser,
  Office,
  UploadHistoryItem,
  UploadResult,
  User,
  UserChanges,
  WeeklyMetric
} from './types'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

/** Raised when the backend responds with a non-2xx status. */
export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** True when a request was cancelled via its AbortSignal, so callers can ignore it. */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

// FastAPI sends `detail` as a string for HTTPException, but as a list of
// { loc, msg, type } objects for 422 validation errors.
function errorMessage(body: unknown, fallback: string): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (item as { msg?: unknown })?.msg)
      .filter((msg): msg is string => typeof msg === 'string')
    if (messages.length > 0) return messages.join('; ')
  }
  return fallback
}

function basicAuthHeader(username: string, password: string): string {
  // btoa only accepts Latin-1, so encode to UTF-8 bytes first instead of letting it throw
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  return `Basic ${btoa(String.fromCharCode(...bytes))}`
}

// HTTP Basic credentials sent with every request after sign-in. Kept in memory only,
// so a page refresh signs you out.
let authHeader: string | null = null

export function setCredentials(username: string, password: string): void {
  authHeader = basicAuthHeader(username, password)
}

export function clearCredentials(): void {
  authHeader = null
}

async function requestResponse(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  if (authHeader && !headers.has('Authorization')) {
    headers.set('Authorization', authHeader)
  }
  const response = await fetch(`${API_URL}${path}`, { ...init, headers })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new ApiError(response.status, errorMessage(body, response.statusText))
  }
  return response
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await requestResponse(path, init)
  return response.json().catch(() => null) as Promise<T>
}

/** Check a username and password with HTTP Basic auth. A 401 means the credentials are wrong. */
export function login(username: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>('/login/login', {
    headers: { Authorization: basicAuthHeader(username, password) },
  })
}

/** Retrieve weekly metrics for the dashboard bar chart. Newest week first; 404 when there's no data. */
export function getMetrics(signal?: AbortSignal): Promise<WeeklyMetric[]> {
  return request<WeeklyMetric[]>('/metrics', { signal })
}

export async function downloadMetricsCsv(
  metric: string, fromWeek: string, toWeek: string, officeId: string
): Promise<Blob> {
  const filters = new URLSearchParams({ metric, from_week: fromWeek, to_week: toWeek })
  if (officeId !== 'all') filters.set('office_id', officeId)
  const response = await requestResponse(`/metrics/export?${filters}`)
  return response.blob()
}

/** Every uploaded row (all departments, metrics, and weeks) as a CSV. Leadership only. */
export async function downloadAllMetricsCsv(): Promise<Blob> {
  const response = await requestResponse('/metrics/export/all')
  return response.blob()
}

/**
 * Upload a CSV of weekly metrics for one department. A 400 lists every problem found;
 * nothing is inserted. Contributors get a 403 for any department but their own.
 */
export function uploadCsv(file: File, officeId: number): Promise<UploadResult> {
  const form = new FormData()
  form.append('file', file)
  form.append('office_id', String(officeId))
  return request<UploadResult>('/uploads', { method: 'POST', body: form })
}

export function listUploads(signal?: AbortSignal): Promise<UploadHistoryItem[]> {
  return request<UploadHistoryItem[]>('/uploads', { signal })
}

export async function undoUpload(id: number): Promise<void> {
  await requestResponse(`/uploads/${id}/undo`, { method: 'POST' })
}

// Departments. Anyone signed in can list them; changing them is admin only.

export function listOffices(signal?: AbortSignal): Promise<Office[]> {
  return request<Office[]>('/offices', { signal })
}

/** A 409 means the name is taken. */
export function createOffice(name: string): Promise<Office> {
  return request<Office>('/offices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export function renameOffice(id: number, name: string): Promise<Office> {
  return request<Office>(`/offices/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

/** A 409 means the department still has data or accounts. */
export function deleteOffice(id: number): Promise<void> {
  return request<void>(`/offices/${id}`, { method: 'DELETE' })
}

// Account management. Admin only; other roles get a 403.

export function listUsers(signal?: AbortSignal): Promise<User[]> {
  return request<User[]>('/users', { signal })
}

/** A 409 means the username is taken; a 422 lists what's wrong with the input. */
export function createUser(user: NewUser): Promise<User> {
  return request<User>('/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user),
  })
}

export function updateUser(id: number, changes: UserChanges): Promise<User> {
  return request<User>(`/users/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
}

export function deleteUser(id: number): Promise<void> {
  return request<void>(`/users/${id}`, { method: 'DELETE' })
}
