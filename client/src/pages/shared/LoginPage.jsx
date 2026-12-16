import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import AuthLayout from '../../layouts/AuthLayout'
import { TextInput, FormError } from '../../components/FormFields'
import Button from '../../components/Button'
import { useAuth } from '../../hooks/useAuth'
import { homePathFor } from '../../utils/constants'
import { fieldErrorsOf } from '../../utils/errors'

export default function LoginPage() {
  const { login, sessionMessage } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const fieldErrors = fieldErrorsOf(error)

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const user = await login(form.email.trim(), form.password)
      navigate(location.state?.from ?? homePathFor(user.role), { replace: true })
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Sign in to ResolveIQ"
      subtitle="Track support requests and work your queue."
      footer={
        <>
          New customer?{' '}
          <Link to="/register" className="font-medium text-indigo-700 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {sessionMessage && !error ? (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
            {sessionMessage}
          </p>
        ) : null}
        <FormError error={error} shownFields={['email', 'password']} />
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          error={fieldErrors.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <TextInput
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={form.password}
          error={fieldErrors.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <Button type="submit" className="w-full" loading={submitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  )
}
