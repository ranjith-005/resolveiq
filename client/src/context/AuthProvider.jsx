import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import api, { setUnauthorizedHandler, tokenStore } from '../services/api'
import { AuthContext } from './authContext'

export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()))
  // Shown on the login page after the server ends a session (expired token, deactivated account).
  const [sessionMessage, setSessionMessage] = useState('')

  useEffect(() => {
    setUnauthorizedHandler((message) => {
      setUser(null)
      setSessionMessage(message || 'Your session has ended. Please sign in again.')
      navigate('/login', { replace: true })
    })
    return () => setUnauthorizedHandler(null)
  }, [navigate])

  // Restore the session on page load.
  useEffect(() => {
    if (!tokenStore.get()) return
    let cancelled = false
    api
      .get('/auth/me')
      .then((data) => {
        if (!cancelled) setUser(data.user)
      })
      .catch(() => {
        if (!cancelled) {
          tokenStore.clear()
          setUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const startSession = useCallback(({ token, user: nextUser }) => {
    tokenStore.set(token)
    setSessionMessage('')
    setUser(nextUser)
    return nextUser
  }, [])

  const login = useCallback(
    async (email, password) => startSession(await api.post('/auth/login', { email, password })),
    [startSession],
  )

  const register = useCallback(
    async (name, email, password) => startSession(await api.post('/auth/register', { name, email, password })),
    [startSession],
  )

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // Logout is stateless on the server; the token is deleted below either way.
    }
    tokenStore.clear()
    setUser(null)
    navigate('/login', { replace: true })
  }, [navigate])

  const value = useMemo(
    () => ({ user, loading, sessionMessage, login, register, logout, setUser }),
    [user, loading, sessionMessage, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
