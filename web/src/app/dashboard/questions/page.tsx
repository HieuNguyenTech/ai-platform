'use client';

import { PageHeader } from '@/components/admin/page-header';
import { QuestionTable } from '@/components/admin/question-table';
import { Icons } from '@/components/icons';

export default function QuestionsPage() {
  return (
    <>
      <PageHeader
        icon={Icons.sparkles}
        title='Câu hỏi gợi ý'
        description='Câu hỏi hiện dưới câu trả lời của chatbot. Sửa hoặc ẩn một câu sẽ áp dụng cho mọi chatbot dùng bài đó.'
      />
      <QuestionTable />
    </>
  );
}
