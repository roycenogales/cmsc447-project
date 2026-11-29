
/**
 * API response types for the Retriever Essentials Dashboard.
 */

// Existing backend health response
export interface HealthResponse {
  status: string
  database: string
}

// Account levels. Mirrors ROLES in backend/app/models/user.py
export type Role = 'admin' | 'contributor' | 'viewer'

// Response from GET /login/login. Mirrors backend/app/schemas/user.py (LoginResponse)
export interface LoginResponse {
  message: string
  username: string
  role: Role
}

// One row from GET /users. Mirrors backend/app/schemas/user.py (UserOut)
export interface User {
  id: number
  username: string
  role: Role
  is_active: boolean
  created_at: string
}

// Body for POST /users
export interface NewUser {
  username: string
  password: string
  role: Role
}

// Body for PATCH /users/{id}; only the fields sent are changed
export interface UserChanges {
  role?: Role
  is_active?: boolean
  password?: string
}

// Response from POST /uploads. Mirrors backend/app/schemas/upload.py (UploadResponse)
export interface UploadResult {
  rows_inserted: number
}

// One row from GET /metrics. Mirrors backend/app/schemas/metrics.py (WeeklyMetricOut)
export interface WeeklyMetric {
  id: number
  week_start: string
  demographic_group: string
  metric: string
  count: number
}
