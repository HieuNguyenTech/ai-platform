'use client';

import { AnalyticsView } from '@/components/admin/analytics-view';
import { PageHeader } from '@/components/admin/page-header';
import { Icons } from '@/components/icons';

export default function AnalyticsPage() {
  return (
    <>
      <PageHeader
        icon={Icons.chart}
        title='Thống kê'
        description='Chatbot đang hoạt động thế nào và cần cải thiện ở đâu.'
      />
      <AnalyticsView />
    </>
  );
}
