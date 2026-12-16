import { Link } from 'react-router'
import { useAuth } from '../../hooks/useAuth'
import { homePathFor } from '../../utils/constants'

export default function NotFoundPage() {
  const { user } = useAuth()
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="font-mono text-sm font-semibold text-indigo-700">404</p>
      <h1 className="text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="text-sm text-slate-600">The page you were looking for does not exist.</p>
      <Link to={user ? homePathFor(user.role) : '/login'} className="mt-2 text-sm font-medium text-indigo-700 hover:underline">
        {user ? 'Go to your dashboard' : 'Go to sign in'}
      </Link>
    </div>
  )
}
