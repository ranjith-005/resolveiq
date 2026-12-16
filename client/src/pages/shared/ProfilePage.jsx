import { useState } from 'react'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { Card, PageHeader } from '../../components/Card'
import { TextInput, FormError, SuccessNote } from '../../components/FormFields'
import Button from '../../components/Button'
import { fieldErrorsOf } from '../../utils/errors'
import { formatDate, labelize } from '../../utils/format'
import { passwordProblem } from '../../utils/validation'

function NameForm() {
  const { user, setUser } = useAuth()
  const [name, setName] = useState(user.name)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSaved('')
    try {
      const data = await api.patch('/auth/me', { name: name.trim() })
      setUser(data.user)
      setSaved('Name updated.')
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="Personal details">
      <form onSubmit={submit} className="space-y-4">
        <FormError error={error} shownFields={['name']} />
        <SuccessNote>{saved}</SuccessNote>
        <TextInput label="Full name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} error={fieldErrorsOf(error).name} />
        <TextInput label="Email" value={user.email} disabled hint="Email address cannot be changed." />
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={!name.trim() || name.trim() === user.name}>
            Save name
          </Button>
        </div>
      </form>
    </Card>
  )
}

function PasswordForm() {
  const empty = { currentPassword: '', newPassword: '', confirm: '' }
  const [form, setForm] = useState(empty)
  const [error, setError] = useState(null)
  const [local, setLocal] = useState({})
  const [saved, setSaved] = useState('')
  const [saving, setSaving] = useState(false)
  const server = fieldErrorsOf(error)

  async function submit(e) {
    e.preventDefault()
    const problems = {}
    if (!form.currentPassword) problems.currentPassword = 'Current password is required'
    const pw = passwordProblem(form.newPassword)
    if (pw) problems.newPassword = pw
    if (form.newPassword !== form.confirm) problems.confirm = 'Passwords do not match'
    setLocal(problems)
    if (Object.keys(problems).length) return

    setSaving(true)
    setError(null)
    setSaved('')
    try {
      await api.patch('/auth/me', { currentPassword: form.currentPassword, newPassword: form.newPassword })
      setForm(empty)
      setSaved('Password changed.')
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  return (
    <Card title="Change password">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError error={error} shownFields={['currentPassword', 'newPassword']} />
        <SuccessNote>{saved}</SuccessNote>
        <TextInput label="Current password" type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} error={local.currentPassword ?? server.currentPassword} />
        <TextInput label="New password" type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} hint="At least 8 characters, with a letter and a number." error={local.newPassword ?? server.newPassword} />
        <TextInput label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={local.confirm} />
        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  )
}

export default function ProfilePage() {
  const { user } = useAuth()
  return (
    <>
      <PageHeader title="Profile" description={`${labelize(user.role)} account · member since ${formatDate(user.createdAt)}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <NameForm />
        <PasswordForm />
      </div>
    </>
  )
}
