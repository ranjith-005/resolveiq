import { useId } from 'react'

const CONTROL =
  'block w-full rounded-md border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs ring-1 ring-inset placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 disabled:bg-slate-50 disabled:text-slate-500'

function Field({ id, label, hint, error, required, children, className = '' }) {
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-800">
          {label}
          {required ? <span className="text-red-600"> *</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function describedBy(id, error, hint) {
  if (error) return `${id}-error`
  if (hint) return `${id}-hint`
  return undefined
}

export function TextInput({ label, hint, error, className, id: givenId, required, ...props }) {
  const autoId = useId()
  const id = givenId ?? autoId
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={className}>
      <input
        id={id}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${CONTROL} ${error ? 'ring-red-400' : 'ring-slate-300'}`}
        {...props}
      />
    </Field>
  )
}

export function TextArea({ label, hint, error, className, id: givenId, required, rows = 5, ...props }) {
  const autoId = useId()
  const id = givenId ?? autoId
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={className}>
      <textarea
        id={id}
        rows={rows}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${CONTROL} ${error ? 'ring-red-400' : 'ring-slate-300'}`}
        {...props}
      />
    </Field>
  )
}

// options: [{ value, label }] or plain strings.
export function SelectInput({ label, hint, error, className, id: givenId, required, options = [], placeholder, ...props }) {
  const autoId = useId()
  const id = givenId ?? autoId
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={className}>
      <select
        id={id}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${CONTROL} pr-8 ${error ? 'ring-red-400' : 'ring-slate-300'}`}
        {...props}
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((opt) => {
          const o = typeof opt === 'string' ? { value: opt, label: opt } : opt
          return (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          )
        })}
      </select>
    </Field>
  )
}

// Group of checkboxes bound to an array of selected values.
export function CheckboxGroup({ legend, options, value = [], onChange, error, hint }) {
  const id = useId()
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      {legend ? <legend className="mb-1 text-sm font-medium text-slate-800">{legend}</legend> : null}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
        {options.map((opt) => {
          const o = typeof opt === 'string' ? { value: opt, label: opt } : opt
          return (
            <label key={o.value} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                checked={value.includes(o.value)}
                onChange={() => toggle(o.value)}
              />
              {o.label}
            </label>
          )
        })}
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </fieldset>
  )
}

// Banner for a request error: the server's message plus any field errors no input shows.
export function FormError({ error, shownFields = [] }) {
  if (!error) return null
  const extra = (error.errors ?? []).filter((e) => !shownFields.includes(e.field))
  return (
    <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-inset ring-red-200">
      <p className="font-medium">{error.message}</p>
      {extra.length ? (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {extra.map((e, i) => (
            <li key={`${e.field}-${i}`}>{e.message}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function SuccessNote({ children }) {
  if (!children) return null
  return (
    <div role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-200">
      {children}
    </div>
  )
}
