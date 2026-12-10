import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../App'
import { clearCredentials, getMetrics } from '../api/client'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  // Credentials live in module state, so reset them between tests
  clearCredentials()
})

type MockRoute = { body: unknown; status?: number }

function loginAs(username: string, role: string, office_id: number | null = null): MockRoute {
  return { body: { message: `Hello ${username}, this is the login route!`, username, role, office_id } }
}

const OFFICES = [
  { id: 1, name: 'Retriever Essentials' },
  { id: 2, name: 'Career Center' },
]

const LOGIN_OK = loginAs('admin', 'admin')

// Each call gets a fresh Response, since a Response body can only be read once.
// Login succeeds as an admin unless a test overrides '/login/login'.
// Keys are a path ('/users') or a method and path ('POST /users'); the method form wins.
function mockFetch(routes: Record<string, MockRoute>) {
  const allRoutes: Record<string, MockRoute> = {
    '/login/login': LOGIN_OK,
    '/offices': { body: OFFICES },
    ...routes,
  }
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    const method = init?.method ?? 'GET'
    const route = allRoutes[`${method} ${path}`] ??
      allRoutes[path] ?? { body: { detail: 'Not Found' }, status: 404 }
    const body = route.status === 204 ? null : JSON.stringify(route.body)
    return Promise.resolve(new Response(body, { status: route.status ?? 200 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Test-only button that navigates like typing a URL. */
function GoTo({ path }: { path: string }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(path)}>
      Go to {path}
    </button>
  )
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

function submitLogin(username: string, password: string) {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

/** Sign in through the login form and wait for the redirect to the upload page. */
async function signIn() {
  renderAt('/login')
  submitLogin('admin', 'secret')
  await screen.findByRole('heading', { name: 'Upload CSV' })
}

test('redirects to login when not signed in', () => {
  mockFetch({})
  renderAt('/upload')

  expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Upload CSV' })).not.toBeInTheDocument()
})

test('correct credentials go to the upload page using basic auth', async () => {
  const fetchMock = mockFetch({})
  await signIn()

  const loginCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/login/login'))
  const headers = new Headers(loginCall?.[1]?.headers)
  expect(headers.get('Authorization')).toBe(`Basic ${btoa('admin:secret')}`)
  expect(screen.getByText('admin')).toBeInTheDocument()
  expect(screen.getByText('System Administrator')).toBeInTheDocument()
})

/** The Authorization header sent with the first request to `path`. */
function authHeaderFor(fetchMock: ReturnType<typeof mockFetch>, path: string) {
  const call = fetchMock.mock.calls.find(([input]) => new URL(String(input)).pathname === path)
  return new Headers(call?.[1]?.headers).get('Authorization')
}

test('requests after sign-in carry the credentials, and sign out stops sending them', async () => {
  const fetchMock = mockFetch({
    '/metrics': { body: [] },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
  await screen.findByText(/No metrics available yet/)

  expect(authHeaderFor(fetchMock, '/metrics')).toBe(`Basic ${btoa('admin:secret')}`)

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  fetchMock.mockClear()
  await getMetrics()

  expect(authHeaderFor(fetchMock, '/metrics')).toBeNull()
})

test('view-only users land on the dashboard without Upload or Users links', async () => {
  mockFetch({
    '/login/login': loginAs('leader', 'viewer'),
    '/metrics': { body: { detail: 'No metrics found' }, status: 404 },
  })
  renderAt('/login')
  submitLogin('leader', 'pass123')

  expect(await screen.findByText(/No metrics available yet/)).toBeInTheDocument()
  expect(screen.getByText('University Leadership')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Upload' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Upload history' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
})

test('contributors can upload but do not see the Users page', async () => {
  mockFetch({
    '/login/login': loginAs('staff', 'contributor', 2),
  })
  renderAt('/login')
  submitLogin('staff', 'pass123')

  expect(await screen.findByRole('heading', { name: 'Upload CSV' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
})

const USERS = [
  { id: 1, username: 'admin', role: 'admin', office_id: null, is_active: true, created_at: '2026-11-29T12:00:00Z' },
  { id: 2, username: 'leader', role: 'viewer', office_id: null, is_active: true, created_at: '2026-11-29T12:00:00Z' },
]

test('admin creates an account from the Users page', async () => {
  const fetchMock = mockFetch({
    'GET /users': { body: USERS },
    'POST /users': {
      body: { id: 3, username: 'carol', role: 'contributor', office_id: 1, is_active: true, created_at: '2026-11-29T13:00:00Z' },
      status: 201,
    },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Users' }))

  // Existing accounts are listed, and admins can't change their own role
  expect(await screen.findByRole('rowheader', { name: 'leader' })).toBeInTheDocument()
  expect(screen.getByLabelText('Role for admin')).toBeDisabled()

  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'carol' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'carolpass' } })
  fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'contributor' } })
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

  expect(await screen.findByText('Created carol (Department Contributor).')).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: 'carol' })).toBeInTheDocument()

  const createCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
  expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({
    username: 'carol',
    password: 'carolpass',
    role: 'contributor',
    office_id: 1,
  })
})

test('Users page shows the backend error when a username is taken', async () => {
  mockFetch({
    'GET /users': { body: USERS },
    'POST /users': { body: { detail: 'That username is already taken' }, status: 409 },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Users' }))
  await screen.findByRole('rowheader', { name: 'leader' })

  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'leader' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'whatever1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

  expect(await screen.findByText('That username is already taken')).toBeInTheDocument()
})

test('non-admins are sent away from the Users page', async () => {
  mockFetch({
    '/login/login': loginAs('staff', 'contributor', 2),
    '/metrics': { body: { detail: 'No metrics found' }, status: 404 },
  })
  render(
    <MemoryRouter initialEntries={['/login']}>
      <App />
      <GoTo path="/users" />
    </MemoryRouter>,
  )
  submitLogin('staff', 'pass123')
  await screen.findByRole('heading', { name: 'Upload CSV' })

  // Typing /users in the address bar as a contributor lands on the dashboard instead
  fireEvent.click(screen.getByRole('button', { name: 'Go to /users' }))

  expect(await screen.findByText(/No metrics available yet/)).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Users' })).not.toBeInTheDocument()
})

test('wrong credentials show an error and stay on the login page', async () => {
  mockFetch({ '/login/login': { body: { detail: 'Invalid credentials' }, status: 401 } })
  renderAt('/login')
  submitLogin('admin', 'wrong')

  expect(await screen.findByText('Wrong username or password.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
})

test('sign out returns to the login page', async () => {
  mockFetch({})
  await signIn()

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

  expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
})

test('dashboard shows the empty state without a backend connection badge', async () => {
  const fetchMock = mockFetch({
    '/metrics': { body: { detail: 'No metrics found' }, status: 404 },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))

  expect(await screen.findByText(/No metrics available yet/)).toBeInTheDocument()
  expect(screen.queryByText(/^Backend:/)).not.toBeInTheDocument()
  expect(fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname)).not.toContain('/health')
})

const METRICS = [
  { id: 1, office_id: 1, week_start: '2026-09-14', demographic_group: 'graduate', metric: 'visits', count: 25 },
  { id: 2, office_id: 1, week_start: '2026-09-14', demographic_group: 'undergraduate', metric: 'visits', count: 75 },
  { id: 3, office_id: 1, week_start: '2026-09-07', demographic_group: 'graduate', metric: 'visits', count: 20 },
  { id: 4, office_id: 1, week_start: '2026-09-07', demographic_group: 'undergraduate', metric: 'visits', count: 60 },
  { id: 5, office_id: 1, week_start: '2026-09-07', demographic_group: 'graduate', metric: 'retention', count: 14 },
]

async function openDashboardWithMetrics() {
  mockFetch({
    '/metrics': { body: METRICS },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
  // Metrics are listed alphabetically, so retention is selected first
  await screen.findByRole('heading', { name: 'retention by demographic group' })
  fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'visits' } })
}

test('dashboard summarizes the selected metric', async () => {
  await openDashboardWithMetrics()

  // Total, latest week, and change from the week before
  expect(screen.getByText('Total visits').nextElementSibling).toHaveTextContent('180')
  expect(screen.getByText('Latest week').nextElementSibling).toHaveTextContent('100')
  expect(screen.getByText('▲ 25% vs Sep 7')).toBeInTheDocument()
  expect(screen.getByText('Largest group').nextElementSibling).toHaveTextContent('undergraduate')
  expect(screen.getByText('75% of total')).toBeInTheDocument()

  // Donut legend shows each group's total and share
  expect(screen.getByLabelText('undergraduate: 135 (75%)')).toBeInTheDocument()
  expect(screen.getByLabelText('graduate: 45 (25%)')).toBeInTheDocument()
})

test('dashboard filters by metric and week range', async () => {
  await openDashboardWithMetrics()
  // Admins can download reports too
  expect(screen.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Download all data' })).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('To week'), { target: { value: '2026-09-07' } })
  expect(screen.getByText('Total visits').nextElementSibling).toHaveTextContent('80')

  fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'retention' } })
  expect(screen.getByText('Total retention').nextElementSibling).toHaveTextContent('14')
  expect(screen.queryByLabelText(/^undergraduate:/)).not.toBeInTheDocument()
})

test('leadership can download a CSV with the current dashboard filters', async () => {
  const fetchMock = mockFetch({
    '/login/login': loginAs('leader', 'viewer'),
    '/metrics': { body: METRICS },
    '/metrics/export': { body: 'week_start,department,demographic_group,metric,count' },
  })
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:filtered-metrics')
    static revokeObjectURL = vi.fn()
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  renderAt('/login')
  submitLogin('leader', 'pass123')

  const downloadButton = await screen.findByRole('button', { name: 'Download CSV' })
  await screen.findByRole('option', { name: 'Retriever Essentials' })
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'visits' } })
  fireEvent.change(screen.getByLabelText('To week'), { target: { value: '2026-09-07' } })
  fireEvent.click(downloadButton)

  await waitFor(() => expect(click).toHaveBeenCalledOnce())
  const downloadLink = click.mock.contexts[0] as HTMLAnchorElement
  expect(downloadLink.download).toBe('retriever-essentials-metrics.csv')
  const exportCall = fetchMock.mock.calls.find(([input]) => new URL(String(input)).pathname === '/metrics/export')
  expect(Object.fromEntries(new URL(String(exportCall?.[0])).searchParams)).toEqual({
    metric: 'visits', from_week: '2026-09-07', to_week: '2026-09-07', office_id: '1',
  })
  expect(authHeaderFor(fetchMock, '/metrics/export')).toBe(`Basic ${btoa('leader:pass123')}`)
})

test('leadership can download all uploaded data regardless of the filters', async () => {
  const fetchMock = mockFetch({
    '/login/login': loginAs('leader', 'viewer'),
    '/metrics': { body: METRICS },
    '/metrics/export/all': { body: 'week_start,department,demographic_group,metric,count' },
  })
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:all-metrics')
    static revokeObjectURL = vi.fn()
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  renderAt('/login')
  submitLogin('leader', 'pass123')

  const downloadAll = await screen.findByRole('button', { name: 'Download all data' })
  fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'retention' } })
  fireEvent.click(downloadAll)

  await waitFor(() => expect(click).toHaveBeenCalledOnce())
  const downloadLink = click.mock.contexts[0] as HTMLAnchorElement
  expect(downloadLink.download).toBe('retriever-essentials-all-metrics.csv')
  const exportCall = fetchMock.mock.calls.find(([input]) => new URL(String(input)).pathname === '/metrics/export/all')
  // No filters are sent: the file has every department, metric, and week
  expect(new URL(String(exportCall?.[0])).search).toBe('')
  expect(authHeaderFor(fetchMock, '/metrics/export/all')).toBe(`Basic ${btoa('leader:pass123')}`)
})

test('upload shows readable messages for FastAPI validation errors', async () => {
  mockFetch({
    '/uploads': {
      body: { detail: [{ loc: ['body', 'file'], msg: 'Field required', type: 'missing' }] },
      status: 422,
    },
  })
  await signIn()
  await screen.findByRole('option', { name: 'Retriever Essentials' })
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '1' } })

  const file = new File(['a,b\n1,2'], 'data.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } })
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }))

  expect(await screen.findByText('Field required')).toBeInTheDocument()
})

test('admins must choose a department before uploading; there is no default', async () => {
  mockFetch({})
  await signIn()
  await screen.findByRole('option', { name: 'Retriever Essentials' })

  const file = new File(['a,b\n1,2'], 'data.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } })

  expect(screen.getByLabelText('Department')).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled()

  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '2' } })
  expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled()
})

// Departments

// The same week and group reported by a second department
const CAREER_CENTER_METRICS = [
  { id: 6, office_id: 2, week_start: '2026-09-14', demographic_group: 'graduate', metric: 'visits', count: 5 },
]

test('dashboard adds departments together and filters to one', async () => {
  mockFetch({
    '/metrics': { body: [...METRICS, ...CAREER_CENTER_METRICS] },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
  await screen.findByLabelText('Department')
  fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'visits' } })

  // All departments: 180 from Retriever Essentials + 5 from Career Center
  expect(screen.getByText('Total visits').nextElementSibling).toHaveTextContent('185')
  expect(screen.getByLabelText('graduate: 50 (27%)')).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '2' } })
  expect(screen.getByText('Total visits').nextElementSibling).toHaveTextContent('5')

  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '1' } })
  expect(screen.getByText('Total visits').nextElementSibling).toHaveTextContent('180')
})

test('dashboard says so when a department has no data yet', async () => {
  mockFetch({
    '/metrics': { body: METRICS },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
  await screen.findByLabelText('Department')

  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '2' } })

  expect(screen.getByText('No data has been uploaded for Career Center yet.')).toBeInTheDocument()
})

test('contributors see their own department on the dashboard with no department filter', async () => {
  mockFetch({
    '/login/login': loginAs('staff', 'contributor', 2),
    '/metrics': { body: CAREER_CENTER_METRICS },
  })
  renderAt('/login')
  submitLogin('staff', 'pass123')
  await screen.findByRole('heading', { name: 'Upload CSV' })
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))

  expect(await screen.findByText(/Weekly service activity for Career Center\./)).toBeInTheDocument()
  expect(screen.queryByLabelText('Department')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Download CSV' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Download all data' })).not.toBeInTheDocument()
})

test('upload sends the chosen department', async () => {
  const fetchMock = mockFetch({
    '/uploads': { body: { rows_inserted: 4 } },
  })
  await signIn()
  // Admins can pick any department
  await screen.findByRole('option', { name: 'Career Center' })
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '2' } })

  const file = new File(['a,b\n1,2'], 'data.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } })
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }))

  expect(await screen.findByText('Inserted 4 rows for Career Center.')).toBeInTheDocument()
  const uploadCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/uploads'))
  const form = uploadCall?.[1]?.body
  expect(form).toBeInstanceOf(FormData)
  expect((form as FormData).get('office_id')).toBe('2')
})

test('contributors upload only to their own department', async () => {
  mockFetch({
    '/login/login': loginAs('staff', 'contributor', 2),
  })
  renderAt('/login')
  submitLogin('staff', 'pass123')
  await screen.findByRole('option', { name: 'Career Center' })

  const select = screen.getByLabelText('Department')
  expect(select).toHaveValue('2')
  expect(select).toBeDisabled()
})

const UPLOAD_HISTORY = [{
  id: 7,
  filename: 'weekly-metrics.csv',
  office_name: 'Career Center',
  uploader_username: 'staff',
  uploaded_at: '2026-11-29T13:00:00Z',
  rows_inserted: 4,
  status: 'completed',
}]

test('admin can confirm an undo and see the batch marked undone', async () => {
  const fetchMock = mockFetch({
    '/uploads': { body: UPLOAD_HISTORY },
    'POST /uploads/7/undo': { body: null, status: 204 },
  })
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  vi.stubGlobal('confirm', confirm)
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Upload history' }))

  const row = (await screen.findByRole('rowheader', { name: 'weekly-metrics.csv' })).closest('tr')!
  expect(within(row).getByText('4')).toBeInTheDocument()
  const undo = within(row).getByRole('button', { name: 'Undo upload weekly-metrics.csv' })
  fireEvent.click(undo)
  expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/undo'))).toBe(false)
  fireEvent.click(undo)

  expect(await within(row).findByText('Undone')).toBeInTheDocument()
  expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  expect(authHeaderFor(fetchMock, '/uploads/7/undo')).toBe(`Basic ${btoa('admin:secret')}`)
})

test('a contributor can see upload history without undo controls', async () => {
  mockFetch({
    '/login/login': loginAs('staff', 'contributor', 2),
    '/uploads': { body: UPLOAD_HISTORY },
  })
  renderAt('/login')
  submitLogin('staff', 'pass123')
  fireEvent.click(await screen.findByRole('link', { name: 'Upload history' }))

  expect(await screen.findByRole('rowheader', { name: 'weekly-metrics.csv' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Undo upload/ })).not.toBeInTheDocument()
})

test('admins see the Departments page and can add one', async () => {
  mockFetch({
    'POST /offices': { body: { id: 3, name: 'Counseling Center' }, status: 201 },
  })
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Departments' }))
  expect(await screen.findByRole('rowheader', { name: 'Career Center' })).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Counseling Center' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add department' }))

  expect(await screen.findByText('Added Counseling Center.')).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: 'Counseling Center' })).toBeInTheDocument()
})

test('deleting a department in use shows why it was refused', async () => {
  mockFetch({
    'DELETE /offices/1': {
      body: { detail: "This department has uploaded data, so it can't be deleted" },
      status: 409,
    },
  })
  vi.stubGlobal('confirm', () => true)
  await signIn()
  fireEvent.click(screen.getByRole('link', { name: 'Departments' }))
  const row = (await screen.findByRole('rowheader', { name: 'Retriever Essentials' })).closest('tr')!

  fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))

  expect(
    await screen.findByText("Retriever Essentials: This department has uploaded data, so it can't be deleted"),
  ).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: 'Retriever Essentials' })).toBeInTheDocument()
})
