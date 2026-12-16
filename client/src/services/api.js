import axios from 'axios'

const TOKEN_KEY = 'resolveiq_token'

const serverUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '')
export const API_BASE_URL = `${serverUrl}/api/v1`

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

// Error thrown by every failed request: the server's message, HTTP status and per-field errors.
export class ApiError extends Error {
  constructor(message, status = 0, errors = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

// AuthContext registers this so an expired or invalid session sends the user to /login.
let unauthorizedHandler = null
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
}

const api = axios.create({ baseURL: API_BASE_URL, timeout: 20000 })

api.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Success: resolve with `data` from { success, data, message }.
// Failure: reject with an ApiError carrying the server's message and errors.
api.interceptors.response.use(
  (response) => {
    const body = response.data
    if (body && typeof body === 'object' && 'success' in body) return body.data
    return body
  },
  (error) => {
    const status = error.response?.status ?? 0
    const body = error.response?.data
    let message = body?.message
    if (!message) {
      message = status
        ? `Request failed with status ${status}`
        : 'Cannot reach the ResolveIQ server. Check your connection and try again.'
    }
    const errors = Array.isArray(body?.errors) ? body.errors : []

    // A failed login/register is a form error, not an expired session. A wrong current password on
    // PATCH /auth/me is a 400, so it never reaches this branch.
    const url = error.config?.url ?? ''
    const isAuthAttempt = /\/auth\/(login|register)$/.test(url)
    const sessionEnded = status === 401 || (status === 403 && /deactivated/i.test(message))
    if (sessionEnded && !isAuthAttempt && tokenStore.get()) {
      tokenStore.clear()
      if (unauthorizedHandler) unauthorizedHandler(message)
      else if (window.location.pathname !== '/login') window.location.assign('/login')
    }
    return Promise.reject(new ApiError(message, status, errors))
  },
)

export default api
