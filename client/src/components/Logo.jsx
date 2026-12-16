export default function Logo({ inverted = false }) {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="h-8 w-8 flex-none" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill="#4338ca" />
        <path d="M10 9h7.5a5 5 0 0 1 1.6 9.74L23 23h-3.6l-3.4-4H13.4v4H10V9zm3.4 3v4h4a2 2 0 0 0 0-4h-4z" fill="#fff" />
      </svg>
      <span className={`text-lg font-semibold tracking-tight ${inverted ? 'text-white' : 'text-slate-900'}`}>
        Resolve<span className={inverted ? 'text-indigo-300' : 'text-indigo-600'}>IQ</span>
      </span>
    </span>
  )
}
