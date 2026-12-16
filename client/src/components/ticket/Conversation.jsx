import { useState } from 'react'
import api from '../../services/api'
import { Card } from '../Card'
import { Tag } from '../Badges'
import Button from '../Button'
import Icon from '../Icon'
import { TextArea, FormError } from '../FormFields'
import { EmptyState } from '../States'
import { formatDateTime, labelize } from '../../utils/format'
import { fieldErrorsOf } from '../../utils/errors'

function CommentItem({ comment, currentUserId }) {
  const internal = comment.visibility === 'INTERNAL'
  const author = comment.authorId
  const mine = author && String(author._id) === String(currentUserId)
  return (
    <li
      className={`rounded-lg border px-4 py-3 ${
        internal ? 'border-amber-300 border-l-4 bg-amber-50' : mine ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-slate-900">{author?.name ?? 'Deleted user'}</span>
        {author?.role ? <span className="text-xs text-slate-500">{labelize(author.role)}</span> : null}
        {internal ? (
          <Tag tone="amber" title="Only agents and administrators can see this">
            <Icon name="lock" className="h-3 w-3" />
            Internal note
          </Tag>
        ) : null}
        <span className="ml-auto text-xs text-slate-500">{formatDateTime(comment.createdAt)}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{comment.message}</p>
    </li>
  )
}

function ReplyBox({ ticket, isStaff, onPosted }) {
  const [message, setMessage] = useState('')
  const [visibility, setVisibility] = useState('PUBLIC')
  const [error, setError] = useState(null)
  const [posting, setPosting] = useState(false)

  if (ticket.status === 'CLOSED') {
    return <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">This ticket is closed. No further replies can be added.</p>
  }

  async function submit(e) {
    e.preventDefault()
    setPosting(true)
    setError(null)
    const sent = message
    try {
      await api.post(`/tickets/${ticket.ticketId}/comments`, { message: sent.trim(), ...(isStaff ? { visibility } : {}) })
      // Keep anything typed while the request was in flight.
      setMessage((current) => (current === sent ? '' : current))
      await onPosted()
    } catch (err) {
      setError(err)
    } finally {
      setPosting(false)
    }
  }

  const internal = isStaff && visibility === 'INTERNAL'
  return (
    <form onSubmit={submit} className="space-y-3">
      {isStaff ? (
        <div role="radiogroup" aria-label="Reply type" className="inline-flex rounded-md p-0.5 ring-1 ring-inset ring-slate-300">
          {[
            { value: 'PUBLIC', label: 'Public reply' },
            { value: 'INTERNAL', label: 'Internal note' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={visibility === opt.value}
              onClick={() => setVisibility(opt.value)}
              className={`rounded px-3 py-1.5 text-sm font-medium ${
                visibility === opt.value ? (opt.value === 'INTERNAL' ? 'bg-amber-700 text-white' : 'bg-indigo-600 text-white') : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      ) : null}
      <FormError error={error} shownFields={['message']} />
      <TextArea
        label={internal ? 'Internal note (staff only)' : isStaff ? 'Reply to customer' : 'Your reply'}
        rows={4}
        maxLength={2000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        error={fieldErrorsOf(error).message}
        hint={`${message.length}/2000${internal ? ' · The customer will not see this note.' : ''}`}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={posting} disabled={!message.trim()} variant={internal ? 'warning' : 'primary'}>
          {internal ? 'Add internal note' : 'Send reply'}
        </Button>
      </div>
    </form>
  )
}

export default function Conversation({ ticket, comments, isStaff, currentUserId, onPosted }) {
  const internalCount = comments.filter((c) => c.visibility === 'INTERNAL').length
  return (
    <Card title="Conversation" description={isStaff ? `${comments.length - internalCount} public, ${internalCount} internal` : undefined}>
      {comments.length === 0 ? (
        <EmptyState title="No messages yet" message={isStaff ? 'Send the first public reply to meet the first response target.' : 'Our team will reply here.'} />
      ) : (
        <ol className="space-y-3">
          {comments.map((c) => (
            <CommentItem key={c._id} comment={c} currentUserId={currentUserId} />
          ))}
        </ol>
      )}
      <div className="mt-5 border-t border-slate-200 pt-5">
        <ReplyBox ticket={ticket} isStaff={isStaff} onPosted={onPosted} />
      </div>
    </Card>
  )
}
