'use client';

import { AnalyticsView } from '@/components/admin/analytics-view';
import { PageHeader } from '@/components/admin/page-header';
import { Icons } from '@/components/icons';

export default function AnalyticsPage() {
  return (
    <>
      <PageHeader icon={Icons.chart} title='Thống kê' description='Hoạt động chatbot: số hội thoại, mức hài lòng, câu hỏi chưa trả lời được, chi phí token và chất lượng qua các lần kiểm thử.' />
      <AnalyticsView />
    </>
  );
}
