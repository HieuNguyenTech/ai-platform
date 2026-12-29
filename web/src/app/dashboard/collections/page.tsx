'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DataTable } from '@/components/data-table/data-table';
import { FilterSelect } from '@/components/data-table/filter-select';
import { useListParams } from '@/hooks/use-list-params';
import { PageHeader } from '@/components/admin/page-header';
import { RowActions } from '@/components/admin/row-actions';
import { useCollectionActions } from '@/components/admin/collection-actions';
import { CollectionForm } from '@/components/admin/collection-form';
import { SecretDialog } from '@/components/admin/secret-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, type Collection, type CollectionRules, type Paginated } from '@/lib/api';
import { formatDate, formatNumber, formatRelative } from '@/lib/format';
import { useState } from 'react';

const RULE_FIELDS: { key: keyof CollectionRules; label: string; placeholder: string }[] = [
  { key: 'sourceIds', label: 'Nguồn', placeholder: 'gst-cms, shop' },
];

/** Hiện nguồn được đọc. Luật cũ có thêm bộ lọc khác vẫn hiện ra, cho tới khi lưu lại chatbot. */
function RuleValues({ rules, field }: { rules: CollectionRules; field: keyof CollectionRules }) {
  const values = rules[field];
  if (!values?.length) return <span className='text-muted-foreground'>Tất cả</span>;
  return <span className='block max-w-44 truncate' title={values.join(', ')}>{values.join(', ')}</span>;
}

export default function CollectionsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<{ slug: string; key: string } | null>(null);
  const { actions, dialog } = useCollectionActions();
  const params = useListParams({ filterKeys: ['chat'] });
  const list = useQuery({
    queryKey: ['collections', params.query],
    queryFn: () => api<Paginated<Collection>>(`collections?${params.query}`),
    placeholderData: (prev) => prev
  });

  const addButton = (
    <Button onClick={() => setCreateOpen(true)}>
      <Icons.add />
      Thêm chatbot
    </Button>
  );

  return (
    <>
      <PageHeader
        title='Chatbot'
        description='Mỗi chatbot đọc dữ liệu từ các nguồn được chọn. Bấm vào một chatbot để cấu hình và chat thử'
        actions={addButton}
      />
      <DataTable
        list={params}
        data={list.data?.data}
        meta={list.data?.meta}
        loading={list.isLoading}
        error={list.error}
        rowKey={(c) => c.slug}
        searchPlaceholder='Tìm tên hoặc slug'
        filters={
          <FilterSelect
            label='Chat: tất cả'
            items={[
              { value: 'on', label: 'Đang bật chat' },
              { value: 'off', label: 'Chưa bật chat' }
            ]}
            value={params.filters.chat}
            onChange={(chat) => params.set({ chat })}
          />
        }
        empty={{
          icon: Icons.robot,
          title: 'Chưa có chatbot nào',
          description: 'Tạo chatbot rồi chọn nguồn dữ liệu nó được đọc',
          action: addButton
        }}
        columns={[
          {
            id: 'name',
            header: 'Chatbot',
            sortKey: 'name',
            hideable: false,
            className: 'w-[22%] min-w-56',
            cell: (c) => (
              <Link
                href={`/dashboard/collections/${encodeURIComponent(c.slug)}`}
                className='font-medium truncate hover:underline'
                onClick={(e) => e.stopPropagation()}
              >
                {c.name}
              </Link>
            )
          },
          ...RULE_FIELDS.map((field) => ({
            id: field.key,
            header: field.label,
            className: 'w-[24%] min-w-48 max-w-64',
            cell: (c: Collection) => <RuleValues rules={c.rules} field={field.key} />
          })),
          {
            id: 'count',
            header: 'Số lượng tài liệu',
            className: 'w-36 min-w-36 text-center',
            cell: (c) => (
              <span className='block text-center font-medium whitespace-nowrap tabular-nums'>
                {formatNumber(c.matchingArticles)} bài viết
              </span>
            )
          },
          {
            id: 'chat',
            header: 'Chat',
            className: 'w-28 min-w-28',
            cell: (c) => <StatusBadge status={c.chatEnabled ? 'enabled' : 'disabled'} />
          },
          {
            id: 'created',
            header: 'Ngày tạo',
            sortKey: 'createdAt',
            className: 'w-36 min-w-36',
            cell: (c) => <span className='text-muted-foreground text-sm'>{formatDate(c.createdAt)}</span>
          },
          {
            id: 'updated',
            header: 'Cập nhật',
            sortKey: 'updatedAt',
            className: 'w-40 min-w-40',
            cell: (c) => <span className='text-muted-foreground whitespace-nowrap'>{formatRelative(c.updatedAt)}</span>
          },
          {
            id: 'actions',
            header: '',
            hideable: false,
            align: 'right',
            className: 'w-14 min-w-14',
            cell: (c) => (
              <RowActions
                actions={[
                  {
                    label: 'Xem chi tiết',
                    icon: Icons.chevronRight,
                    onClick: () => router.push(`/dashboard/collections/${encodeURIComponent(c.slug)}`)
                  },
                  'separator',
                  ...actions(c)
                ]}
              />
            )
          }
        ]}
      />
      {dialog}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-3xl'>
          <DialogHeader>
            <DialogTitle>Thêm chatbot</DialogTitle>
          </DialogHeader>
          <CollectionForm
            current={null}
            onCancel={() => setCreateOpen(false)}
            onSaved={(r) => {
              qc.invalidateQueries({ queryKey: ['collections'] });
              setCreateOpen(false);
              if (r.apiKey) setCreated({ slug: r.slug, key: r.apiKey });
              else router.push(`/dashboard/collections/${encodeURIComponent(r.slug)}`);
            }}
          />
        </DialogContent>
      </Dialog>
      <SecretDialog
        title='Khóa Knowledge của chatbot'
        description='Chỉ hiển thị một lần. Dùng cho Dify và máy chủ gọi API chat.'
        value={created?.key ?? null}
        onClose={() => created && router.push(`/dashboard/collections/${encodeURIComponent(created.slug)}`)}
      />
    </>
  );
}
