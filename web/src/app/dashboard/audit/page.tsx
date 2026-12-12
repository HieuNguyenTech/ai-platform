'use client';

import { useQuery } from '@tanstack/react-query';
import { DataTable } from '@/components/data-table/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { useListParams } from '@/hooks/use-list-params';
import { api, type AuditRow, type Paginated } from '@/lib/api';
import { formatDate } from '@/lib/format';

const ACTION: Record<string, string> = { POST: 'Thêm / thực hiện', PUT: 'Sửa', DELETE: 'Xóa', LOGIN: 'Đăng nhập', SETUP: 'Khởi tạo' };

export default function AuditPage() {
  const list = useListParams({ filterKeys: [] });
  const rows = useQuery({
    queryKey: ['audit', list.query],
    queryFn: () => api<Paginated<AuditRow>>(`audit?${list.query}`),
    placeholderData: (prev) => prev
  });
  return (
    <>
      <PageHeader icon={Icons.clock} title='Nhật ký thao tác' description='Ai đã đăng nhập, thêm, sửa hoặc xóa gì. Không lưu nội dung dữ liệu.' />
      <DataTable
        list={list}
        data={rows.data?.data}
        meta={rows.data?.meta}
        loading={rows.isLoading}
        error={rows.error}
        rowKey={(r) => r.id}
        searchPlaceholder='Tìm người dùng hoặc đường dẫn…'
        empty={{ icon: Icons.clock, title: 'Chưa có thao tác nào', description: 'Các thao tác thay đổi dữ liệu sẽ được ghi ở đây.' }}
        columns={[
          { id: 'time', header: 'Thời gian', sortKey: 'createdAt', cell: (r) => <span className='whitespace-nowrap'>{formatDate(r.createdAt)}</span> },
          { id: 'user', header: 'Người dùng', sortKey: 'username', cell: (r) => <span className='font-medium'>{r.username}</span> },
          { id: 'action', header: 'Thao tác', sortKey: 'action', cell: (r) => ACTION[r.action] ?? r.action },
          { id: 'target', header: 'Đối tượng', className: 'max-w-md', cell: (r) => <span className='block truncate font-mono text-xs' title={r.target}>{r.target.replace('/api/v1/admin/', '')}</span> },
          {
            id: 'status',
            header: 'Kết quả',
            cell: (r) => <StatusBadge label={r.status && r.status < 400 ? 'Thành công' : `Lỗi ${r.status ?? ''}`} tone={r.status && r.status < 400 ? 'success' : 'danger'} />
          },
          { id: 'ip', header: 'IP', cell: (r) => <span className='text-muted-foreground font-mono text-xs'>{r.ip}</span> }
        ]}
      />
    </>
  );
}
