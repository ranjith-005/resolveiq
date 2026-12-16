import { useState } from 'react'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { Card, PageHeader } from '../../components/Card'
import { Tag } from '../../components/Badges'
import Pagination from '../../components/Pagination'
import { TextInput, SelectInput, SuccessNote } from '../../components/FormFields'
import { LoadingState, ErrorState, EmptyState } from '../../components/States'
import { formatDate } from '../../utils/format'
import UserStatusAction from './UserStatusAction'

const PAGE_SIZE = 20

export default function CustomerManagementPage() {
  const [q, setQ] = useState('')
  const [isActive, setIsActive] = useState('')
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState('')
  const search = useDebouncedValue(q.trim(), 350)

  const { data, error, loading, reload } = useApi(
    () =>
      api.get('/users', {
        params: { role: 'CUSTOMER', page, limit: PAGE_SIZE, ...(search ? { q: search } : {}), ...(isActive ? { isActive } : {}) },
      }),
    [search, isActive, page],
  )

  return (
    <>
      <PageHeader title="Customers" description="Customer accounts. Deactivated customers cannot sign in." />
      <div className="mb-4">
        <SuccessNote>{notice}</SuccessNote>
      </div>
      <Card bodyClassName="">
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 p-4 sm:grid-cols-3">
          <TextInput
            className="sm:col-span-2"
            label="Search"
            type="search"
            placeholder="Name or email"
            maxLength={100}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
          />
          <SelectInput
            label="Account"
            value={isActive}
            onChange={(e) => {
              setIsActive(e.target.value)
              setPage(1)
            }}
            placeholder="Active and inactive"
            options={[
              { value: 'true', label: 'Active only' },
              { value: 'false', label: 'Inactive only' },
            ]}
          />
        </div>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} onRetry={reload} />
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState title="No customers found" message={search ? 'Try another name or email.' : undefined} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th scope="col" className="px-4 py-3">Name</th>
                    <th scope="col" className="px-4 py-3">Email</th>
                    <th scope="col" className="px-4 py-3">Joined</th>
                    <th scope="col" className="px-4 py-3">Account</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {data.items.map((c) => (
                    <tr key={c._id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                      <td className="px-4 py-3 text-slate-700">{c.email}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(c.createdAt)}</td>
                      <td className="px-4 py-3">{c.isActive ? <Tag tone="green">Active</Tag> : <Tag tone="red">Inactive</Tag>}</td>
                      <td className="px-4 py-3 text-right">
                        <UserStatusAction
                          user={c}
                          onDone={async ({ user }) => {
                            await reload({ silent: true })
                            setNotice(`${user.name} ${user.isActive ? 'activated' : 'deactivated'}.`)
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} limit={data.limit} total={data.total} onPageChange={setPage} />
          </>
        )}
      </Card>
    </>
  )
}
