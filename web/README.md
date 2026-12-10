# GST AI Platform: giao diện quản trị

Next.js 16 + shadcn/ui. Đăng nhập bằng `ADMIN_API_KEY` của platform; khóa nằm trong cookie httpOnly,
mọi lời gọi đi qua `/api/admin/*` của app này rồi mới tới API platform (trình duyệt không thấy khóa).

Trang: Tổng quan (trạng thái, reindex), Nguồn dữ liệu, Chatbot (collection), Job lỗi.

## Chạy dev

```bash
cp env.example.txt .env.local   # BACKEND_URL trỏ tới API platform
npm install
npm run dev                     # http://localhost:3000
```

## Docker

Chạy cùng platform từ thư mục gốc: `docker compose up -d --build` (service `web`, cổng 3000).
