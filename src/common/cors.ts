/** Header CORS cho API chat và widget.js: phản chiếu Origin; quyền thật kiểm tra bằng khóa + danh sách Origin. */
export function corsHeaders(origin: string | undefined): Record<string, string> {
  return {
    'access-control-allow-origin': origin || '*',
    'access-control-allow-headers': 'content-type, authorization, x-widget-key, x-chat-channel',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-max-age': '600',
    vary: 'Origin',
  };
}
