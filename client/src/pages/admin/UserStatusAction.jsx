import { useState } from 'react'
import api from '../../services/api'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'

// Activate / deactivate via PATCH /users/:id/status, always behind a confirmation dialog.
export default function UserStatusAction({ user, onDone, disabled }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const deactivate = user.isActive
  const isAgent = user.role === 'AGENT'

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const result = await api.patch(`/users/${user._id}/status`, { isActive: !user.isActive })
      setOpen(false)
      onDone(result)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button size="sm" variant={deactivate ? 'secondary' : 'primary'} onClick={() => setOpen(true)} disabled={disabled}>
        {deactivate ? 'Deactivate' : 'Activate'}
      </Button>
      <ConfirmDialog
        open={open}
        title={`${deactivate ? 'Deactivate' : 'Activate'} ${user.name}?`}
        message={
          deactivate
            ? `${user.name} will be signed out on their next request and cannot log in.${
                isAgent ? ' They stop receiving new tickets, and their active tickets are flagged for reassignment.' : ''
              }`
            : `${user.name} will be able to sign in again.${isAgent ? ' Set their availability to receive new tickets.' : ''}`
        }
        confirmLabel={deactivate ? 'Deactivate' : 'Activate'}
        tone={deactivate ? 'danger' : 'primary'}
        loading={busy}
        error={error}
        onConfirm={confirm}
        onCancel={() => {
          setOpen(false)
          setError(null)
        }}
      />
    </>
  )
}
