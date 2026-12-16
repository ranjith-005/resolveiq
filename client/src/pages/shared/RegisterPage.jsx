import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import AuthLayout from '../../layouts/AuthLayout'
import { TextInput, FormError } from '../../components/FormFields'
import Button from '../../components/Button'
import { useAuth } from '../../hooks/useAuth'
import { homePathFor } from '../../utils/constants'
import { fieldErrorsOf } from '../../utils/errors'
import { passwordProblem } from '../../utils/validation'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState(null)
  const [localErrors, setLocalErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const serverErrors = fieldErrorsOf(error)

  async function handleSubmit(e) {
    e.preventDefault()
    const problems = {}
    if (!form.name.trim()) problems.name = 'Name is required'
    if (!form.email.trim()) problems.email = 'Email is required'
    const pw = passwordProblem(form.password)
    if (pw) problems.password = pw
    if (form.password !== form.confirm) problems.confirm = 'Passwords do not match'
    setLocalErrors(problems)
    if (Object.keys(problems).length) return

    setSubmitting(true)
    setError(null)
    try {
      const user = await register(form.name.trim(), form.email.trim(), form.password)
      navigate(homePathFor(user.role), { replace: true })
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Customer accounts can raise and track support tickets."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-indigo-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormError error={error} shownFields={['name', 'email', 'password']} />
        <TextInput label="Full name" autoComplete="name" required maxLength={100} value={form.name} onChange={set('name')} error={localErrors.name ?? serverErrors.name} />
        <TextInput label="Email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} error={localErrors.email ?? serverErrors.email} />
        <TextInput
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={form.password}
          onChange={set('password')}
          hint="At least 8 characters, with a letter and a number."
          error={localErrors.password ?? serverErrors.password}
        />
        <TextInput label="Confirm password" type="password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} error={localErrors.confirm} />
        <Button type="submit" className="w-full" loading={submitting}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  )
}
