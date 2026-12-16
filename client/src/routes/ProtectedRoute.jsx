import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import { LoadingState } from '../components/States'
import { homePathFor } from '../utils/constants'

// Signed out -> /login (remembering where they were going).
// Signed in with another role -> their own dashboard.
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Checking your session…" />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (roles && !roles.includes(user.role)) return <Navigate to={homePathFor(user.role)} replace />
  return children ?? <Outlet />
}

// For /login and /register: a signed-in user goes straight to their dashboard.
export function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <LoadingState label="Checking your session…" />
  if (user) return <Navigate to={homePathFor(user.role)} replace />
  return children ?? <Outlet />
}

export function HomeRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <LoadingState label="Checking your session…" />
  return <Navigate to={user ? homePathFor(user.role) : '/login'} replace />
}
