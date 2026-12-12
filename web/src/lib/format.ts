export function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

export function formatNumber(n?: number | null) {
  return n == null ? '—' : n.toLocaleString('vi-VN');
}

/** Byte -> chuỗi dễ đọc (B, KB, MB, GB). */
export function formatBytes(n?: number | null) {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('vi-VN', { maximumFractionDigits: v >= 100 ? 0 : 1 })} ${units[i]}`;
}

export function formatRelative(value?: string | null) {
  if (!value) return '—';
  const s = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} ngày trước`;
  return formatDate(value);
}

export function formatDuration(ms?: number | null) {
  if (ms == null) return '—';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

/** Trạng thái kỹ thuật -> nhãn tiếng Việt + màu, dùng chung cho mọi bảng. */
const STATUS: Record<string, { label: string; tone: Tone }> = {
  indexed: { label: 'Đã xử lý', tone: 'success' },
  done: { label: 'Hoàn tất', tone: 'success' },
  active: { label: 'Hoạt động', tone: 'success' },
  enabled: { label: 'Đang bật', tone: 'success' },
  pending: { label: 'Chờ xử lý', tone: 'warning' },
  processing: { label: 'Đang xử lý', tone: 'info' },
  failed: { label: 'Lỗi', tone: 'danger' },
  error: { label: 'Lỗi', tone: 'danger' },
  deleted: { label: 'Đã xóa', tone: 'neutral' },
  disabled: { label: 'Đang tắt', tone: 'neutral' },
  inactive: { label: 'Ngừng', tone: 'neutral' }
};

export function statusInfo(status: string): { label: string; tone: Tone } {
  return STATUS[status] ?? { label: status, tone: 'neutral' };
}
