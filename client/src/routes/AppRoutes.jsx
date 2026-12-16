import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { LoadingState } from '../components/States'
import ProtectedRoute, { HomeRedirect, PublicOnlyRoute } from './ProtectedRoute'
import AppLayout from '../layouts/AppLayout'
import LoginPage from '../pages/shared/LoginPage'
import RegisterPage from '../pages/shared/RegisterPage'
import NotFoundPage from '../pages/shared/NotFoundPage'
import ProfilePage from '../pages/shared/ProfilePage'
import CreateTicketPage from '../pages/shared/CreateTicketPage'
import TicketDetailsPage from '../pages/shared/TicketDetailsPage'
import CustomerDashboard from '../pages/customer/CustomerDashboard'
import MyTicketsPage from '../pages/customer/MyTicketsPage'
import AgentDashboard from '../pages/agent/AgentDashboard'
import AssignedTicketsPage from '../pages/agent/AssignedTicketsPage'
import WorkloadPage from '../pages/agent/WorkloadPage'
import AdminDashboard from '../pages/admin/AdminDashboard'
import AllTicketsPage from '../pages/admin/AllTicketsPage'
import AgentManagementPage from '../pages/admin/AgentManagementPage'
import CustomerManagementPage from '../pages/admin/CustomerManagementPage'
import SlaConfigPage from '../pages/admin/SlaConfigPage'

// Charts (recharts) are only needed here, so this page is loaded on demand.
const AnalyticsPage = lazy(() => import('../pages/admin/AnalyticsPage'))

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
      <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />

      <Route element={<ProtectedRoute roles={['CUSTOMER']} />}>
        <Route path="/customer" element={<AppLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<CustomerDashboard />} />
          <Route path="new-ticket" element={<CreateTicketPage />} />
          <Route path="tickets" element={<MyTicketsPage />} />
          <Route path="tickets/:id" element={<TicketDetailsPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['AGENT']} />}>
        <Route path="/agent" element={<AppLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AgentDashboard />} />
          <Route path="tickets" element={<AssignedTicketsPage />} />
          <Route path="tickets/:id" element={<TicketDetailsPage />} />
          <Route path="workload" element={<WorkloadPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['ADMIN']} />}>
        <Route path="/admin" element={<AppLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="tickets" element={<AllTicketsPage />} />
          <Route path="tickets/:id" element={<TicketDetailsPage />} />
          <Route path="new-ticket" element={<CreateTicketPage />} />
          <Route path="agents" element={<AgentManagementPage />} />
          <Route path="customers" element={<CustomerManagementPage />} />
          <Route path="sla" element={<SlaConfigPage />} />
          <Route
            path="analytics"
            element={
              <Suspense fallback={<LoadingState label="Loading analytics…" />}>
                <AnalyticsPage />
              </Suspense>
            }
          />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
