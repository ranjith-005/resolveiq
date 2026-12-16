import { NavLink } from 'react-router'
import Icon from './Icon'
import Logo from './Logo'
import { NAV_ITEMS } from '../utils/navigation'

const ROLE_LABEL = { CUSTOMER: 'Customer portal', AGENT: 'Agent workspace', ADMIN: 'Administration' }

// Fixed on large screens; an off-canvas drawer below `lg`, opened from the Navbar.
export default function Sidebar({ role, open, onClose }) {
  const items = NAV_ITEMS[role] ?? []
  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-slate-900/50 lg:hidden ${open ? 'block' : 'hidden'}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Main navigation"
      >
        <div className="flex h-16 items-center justify-between px-5">
          <Logo inverted />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <Icon name="close" />
          </button>
        </div>
        <p className="px-5 pb-2 text-xs font-medium uppercase tracking-wider text-slate-400">{ROLE_LABEL[role]}</p>
        <nav className="flex-1 overflow-y-auto px-3 pb-6">
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      isActive ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`
                  }
                >
                  <Icon name={item.icon} className="h-5 w-5 flex-none" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </>
  )
}
