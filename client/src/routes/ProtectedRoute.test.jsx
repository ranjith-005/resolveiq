import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthContext } from '../context/authContext'
import ProtectedRoute from './ProtectedRoute'

function renderAt(path, auth) {
  return render(
    <AuthContext.Provider value={{ loading: false, user: null, ...auth }}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<p>Login page</p>} />
          <Route element={<ProtectedRoute roles={['CUSTOMER']} />}>
            <Route path="/customer/dashboard" element={<p>Customer dashboard</p>} />
          </Route>
          <Route element={<ProtectedRoute roles={['AGENT']} />}>
            <Route path="/agent/dashboard" element={<p>Agent dashboard</p>} />
          </Route>
          <Route element={<ProtectedRoute roles={['ADMIN']} />}>
            <Route path="/admin/dashboard" element={<p>Admin dashboard</p>} />
            <Route path="/admin/analytics" element={<p>Admin analytics</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

const userWith = (role) => ({ _id: 'u1', name: 'Test User', role })

describe('ProtectedRoute', () => {
  it('sends a signed-out user to /login', () => {
    renderAt('/admin/analytics', { user: null })
    expect(screen.getByText('Login page')).toBeInTheDocument()
    expect(screen.queryByText('Admin analytics')).not.toBeInTheDocument()
  })

  it('sends a customer who opens an admin page to the customer dashboard', () => {
    renderAt('/admin/analytics', { user: userWith('CUSTOMER') })
    expect(screen.getByText('Customer dashboard')).toBeInTheDocument()
    expect(screen.queryByText('Admin analytics')).not.toBeInTheDocument()
  })

  it('sends an agent who opens a customer page to the agent dashboard', () => {
    renderAt('/customer/dashboard', { user: userWith('AGENT') })
    expect(screen.getByText('Agent dashboard')).toBeInTheDocument()
  })

  it('sends an admin who opens an agent page to the admin dashboard', () => {
    renderAt('/agent/dashboard', { user: userWith('ADMIN') })
    expect(screen.getByText('Admin dashboard')).toBeInTheDocument()
  })

  it('renders the page for the right role', () => {
    renderAt('/admin/analytics', { user: userWith('ADMIN') })
    expect(screen.getByText('Admin analytics')).toBeInTheDocument()
  })

  it('waits while the session is being restored', () => {
    renderAt('/admin/analytics', { user: null, loading: true })
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session')
    expect(screen.queryByText('Login page')).not.toBeInTheDocument()
  })
})
