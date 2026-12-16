// Sidebar entries per role.
export const NAV_ITEMS = {
  CUSTOMER: [
    { to: '/customer/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/customer/new-ticket', label: 'Create ticket', icon: 'plus' },
    { to: '/customer/tickets', label: 'My tickets', icon: 'ticket' },
    { to: '/customer/profile', label: 'Profile', icon: 'user' },
  ],
  AGENT: [
    { to: '/agent/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/agent/tickets', label: 'Assigned tickets', icon: 'ticket' },
    { to: '/agent/workload', label: 'Workload', icon: 'workload' },
    { to: '/agent/profile', label: 'Profile', icon: 'user' },
  ],
  ADMIN: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/admin/tickets', label: 'All tickets', icon: 'ticket' },
    { to: '/admin/new-ticket', label: 'Create ticket', icon: 'plus' },
    { to: '/admin/agents', label: 'Agents', icon: 'agent' },
    { to: '/admin/customers', label: 'Customers', icon: 'users' },
    { to: '/admin/sla', label: 'SLA configuration', icon: 'clock' },
    { to: '/admin/analytics', label: 'Analytics', icon: 'chart' },
    { to: '/admin/profile', label: 'Profile', icon: 'user' },
  ],
}
