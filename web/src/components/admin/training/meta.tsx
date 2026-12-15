import { StatusBadge } from '@/components/admin/status-badge';
import type { TrainingAction, TrainingCause, TrainingItem } from '@/lib/api';
import type { Tone } from '@/lib/format';

export const CAUSES: Record<TrainingCause, { label: string; tone: Tone; hint: string }> = {
  no_knowledge: {
    label: 'Thiếu kiến thức',
    tone: 'danger',
    hint: 'Kho dữ liệu không có nội dung liên quan đến câu hỏi.'
  },
  weak_match: {
    label: 'Nội dung chưa khớp',
    tone: 'warning',
    hint: 'Có bài gần giống nhưng chưa trả lời đúng ý câu hỏi.'
  },
  bad_answer: {
    label: 'Trả lời chưa tốt',
    tone: 'info',
    hint: 'Đã tìm đúng nội dung nhưng câu trả lời vẫn bị đánh giá thấp.'
  },
  no_retrieval: {
    label: 'Không tra cứu kho',
    tone: 'warning',
    hint: 'Bot trả lời mà không tìm trong kho kiến thức.'
  },
  system_error: { label: 'Lỗi hệ thống', tone: 'danger', hint: 'Dify báo lỗi khi xử lý câu hỏi.' },
  unknown: {
    label: 'Chưa phân loại',
    tone: 'neutral',
    hint: 'Chưa đủ dữ liệu để kết luận nguyên nhân.'
  }
};

export const ACTIONS: Record<TrainingAction, string> = {
  add_faq: 'Tạo bài hỏi-đáp (FAQ) cho câu hỏi này.',
  improve_article: 'Mở bài viết liên quan và bổ sung hoặc viết lại phần trả lời cho rõ ý.',
  review_prompt: 'Xem lại system prompt của bot: nội dung đã đúng nhưng cách trả lời chưa tốt.',
  review_workflow: 'Kiểm tra workflow Dify: câu hỏi này không đi qua bước tra cứu kiến thức.',
  check_workflow: 'Kiểm tra workflow, khóa API và model của app Dify.',
  review: 'Xem xét thủ công.'
};

export const SOURCES: Record<TrainingItem['source'], string> = {
  feedback: 'Bị đánh giá thấp',
  unanswered: 'Không tìm thấy nội dung',
  error: 'Lỗi',
  manual: 'Nhập tay',
  deferred: 'Bot không trả lời được'
};

export const STATUS: Record<TrainingItem['status'], { label: string; tone: Tone }> = {
  open: { label: 'Chờ xử lý', tone: 'warning' },
  resolved: { label: 'Đã xử lý', tone: 'success' },
  ignored: { label: 'Đã bỏ qua', tone: 'neutral' }
};

export const CAUSE_ORDER = Object.keys(CAUSES) as TrainingCause[];

export function CauseBadge({ cause }: { cause: TrainingCause | null }) {
  const c = CAUSES[cause ?? 'unknown'];
  return <StatusBadge label={c.label} tone={c.tone} title={c.hint} />;
}

export const RESOLUTION: Record<NonNullable<TrainingItem['resolution']>, string> = {
  faq: 'Đã tạo FAQ',
  article_update: 'Đã sửa bài viết hoặc prompt',
  ignored: 'Bỏ qua'
};
