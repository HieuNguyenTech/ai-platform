'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { AssignDialog } from '@/components/admin/tenants/assign-dialog';
import { TenantDialog, type TenantRef } from '@/components/admin/tenants/tenant-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import { useMe } from '@/hooks/use-me';
import { api, type Paginated, type Tenant } from '@/lib/api';
import { formatRelative } from '@/lib/format';

/** Doanh nghiệp (tenant): mỗi doanh nghiệp có tài khoản, nguồn dữ liệu và chatbot riêng, không thấy dữ liệu của nhau. */
export default function TenantsPage() {
  const me = useMe().data;
  const [editing, setEditing] = useState<Tenant | 'new' | null>(null);
  const [assigning, setAssigning] = useState<TenantRef | null>(null);
  const list = useListParams({ filterKeys: [], prefix: 'tn_' });
  const rows = useQuery({
    queryKey: ['tenants', 'list', list.query],
    queryFn: () => api<Paginated<Tenant>>(`tenants?${list.query}`),
    placeholderData: (prev) => prev
  });
  if (me && (me.role !== 'admin' || me.tenantId))
    return (
      <p className='text-muted-foreground text-sm'>
        Chỉ quản trị viên nền tảng mới xem được trang này.
      </p>
    );

  return (
    <>
      <PageHeader
        title='Doanh nghiệp'
        description='Mỗi doanh nghiệp có tài khoản, nguồn dữ liệu và chatbot riêng, không thấy dữ liệu của nhau'
        actions={
          <Button onClick={() => setEditing('new')}>
            <Icons.add /> Thêm doanh nghiệp
          </Button>
        }
      />
      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => r.id}
        onRowClick={setEditing}
        searchPlaceholder='Tìm doanh nghiệp'
        empty={{
          icon: Icons.building,
          title: 'Chưa có doanh nghiệp nào',
          description:
            'Dữ liệu hiện có chưa thuộc doanh nghiệp nào, chỉ quản trị nền tảng thấy. Tạo doanh nghiệp rồi gán chatbot và nguồn cho họ'
        }}
        columns={[
          {
            id: 'name',
            header: 'Doanh nghiệp',
            hideable: false,
            sortKey: 'name',
            cell: (r) => (
              <div className='grid'>
                <span className='font-medium'>{r.name}</span>
                {r.kind === 'individual' && (
                  <span className='text-muted-foreground text-xs'>Cá nhân</span>
                )}
                {r.taxCode && (
                  <span className='text-muted-foreground text-xs'>MST {r.taxCode}</span>
                )}
              </div>
            )
          },
          {
            id: 'contact',
            header: 'Liên hệ',
            cell: (r) =>
              r.contactName || r.phone || r.email ? (
                <div className='grid'>
                  {r.contactName && <span>{r.contactName}</span>}
                  <span className='text-muted-foreground text-xs'>
                    {[r.phone, r.email].filter(Boolean).join(' · ')}
                  </span>
                </div>
              ) : (
                <span className='text-muted-foreground'>—</span>
              )
          },
          {
            id: 'users',
            header: 'Tài khoản',
            align: 'right',
            cell: (r) => <span className='tabular-nums'>{r.users}</span>
          },
          {
            id: 'bots',
            header: 'Chatbot',
            align: 'right',
            cell: (r) => <span className='tabular-nums'>{r.collections}</span>
          },
          {
            id: 'sources',
            header: 'Nguồn',
            align: 'right',
            cell: (r) => <span className='tabular-nums'>{r.sources}</span>
          },
          {
            id: 'active',
            header: 'Trạng thái',
            cell: (r) => (
              <StatusBadge
                label={r.active ? 'Hoạt động' : 'Đã khóa'}
                tone={r.active ? 'success' : 'neutral'}
              />
            )
          },
          {
            id: 'created',
            header: 'Tạo lúc',
            sortKey: 'createdAt',
            align: 'right',
            cell: (r) => (
              <span className='text-muted-foreground'>{formatRelative(r.createdAt)}</span>
            )
          }
        ]}
      />
      <TenantDialog
        target={editing}
        onClose={() => setEditing(null)}
        onAssign={(t) => {
          setEditing(null);
          setAssigning(t);
        }}
      />
      <AssignDialog tenant={assigning} onClose={() => setAssigning(null)} />
    </>
  );
}
