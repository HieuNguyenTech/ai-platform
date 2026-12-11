# GST AI Platform

AI Server độc lập: Backend đẩy bài viết sang (webhook, ký HMAC) → chunk → embed → pgvector → Dify/Claude đọc qua **MCP**.
NestJS 11 (Fastify) + PostgreSQL/pgvector. Modular monolith: `articles`, `ingestion`, `search`, `mcp`, `admin`, `auth`.

## Chạy thử

```bash
cp .env.example .env        # đổi ADMIN_API_KEY, MCP_API_KEY (mặc định embedding đã trỏ tới bge-m3 chạy tại máy)
docker compose up -d                              # Postgres + pgvector (cổng 5433)
docker compose up -d         # embedding mã nguồn mở bge-m3 (lần đầu tải ~2.3GB, cần ~4GB RAM)
npm install
npm run build
npm run migrate             # tạo bảng; số chiều vector lấy từ EMBEDDING_DIM
npm run start:dev           # API + worker chung một process
```

Tách worker riêng: đặt `WORKER_ENABLED=false` cho API, chạy thêm `npm run start:worker`.

## Quy trình đầu tiên

1. Tạo source (secret chỉ hiện một lần):
   ```bash
   curl -X POST localhost:3100/api/v1/admin/sources -H "X-Admin-Key: $ADMIN_API_KEY" \
     -H "content-type: application/json" \
     -d '{"sourceId":"gst-cms","name":"GST CMS"}'
   ```
2. Backend đẩy bài: `POST /api/v1/ingest/articles` (body theo tài liệu thiết kế, thêm `language`: `vi`/`en`).
3. Theo dõi: `GET /api/v1/admin/status`, `/admin/jobs/:id`, `/admin/jobs-failed`.
4. **Dify (khuyên dùng): External Knowledge API.** Dify → Knowledge → External Knowledge API → Add:
   - Mỗi chatbot một link + khóa riêng: xem mục "Nhiều nguồn, mỗi chatbot một kho" bên dưới.
   - (Cách chung: API Endpoint `http://<host>:3100`, API Key = `MCP_API_KEY`.)
   - Rồi "Connect to an External Knowledge Base": ô **External Knowledge ID** nhập slug của một collection (xem mục dưới) hoặc `all`.
   - Hợp đồng API theo https://docs.dify.ai (External Knowledge API). `metadata_condition` hiện được bỏ qua (Dify chưa có UI cho nó).
   - Chatbot dùng như Knowledge Base thường (node Knowledge Retrieval).
   - Nếu Dify chạy trong Docker, `localhost` là chính container Dify: dùng `host.docker.internal` hoặc IP máy.

   Hoặc Dify kết nối MCP: URL `http://<host>:3100/api/v1/mcp-server` (Streamable HTTP, trả JSON, stateless; không dùng đường dẫn `/mcp` trần vì bị lỗi khung chunk, chưa rõ nguyên nhân), header `Authorization: Bearer <MCP_API_KEY>`.
   Tool: `search_knowledge`, `get_article`, `get_latest_articles`.

## Embedding (mã nguồn mở, chạy tại máy)

Mặc định dùng **BAAI/bge-m3** (đa ngôn ngữ, tốt cho tiếng Việt, 1024 chiều) qua Hugging Face Text Embeddings Inference
trong `docker-compose.yml` (profile `embeddings`), API tương thích OpenAI nên platform chỉ cần `EMBEDDING_BASE_URL`.
- Đổi sang OpenAI hoặc endpoint khác: sửa `EMBEDDING_*` trong `.env`. **Số chiều vector cố định lúc migrate**: đổi model khác số chiều thì phải tạo DB mới (hoặc viết migration riêng) rồi `reindex`.
- Có GPU: dùng image CUDA của TEI, nhanh hơn nhiều. Máy ít RAM: hạ `--max-batch-tokens` hoặc dùng model nhỏ hơn (ví dụ multilingual-e5-small, 384 chiều).
- Đo thử trên 6 bài mẫu tiếng Việt với câu hỏi diễn đạt khác văn bản gốc: 7/7 câu đúng ở hạng 1, ~100ms/truy vấn trên CPU. Mẫu rất nhỏ; hãy đo lại trên dữ liệu thật của bạn.
- `KEYWORD_WEIGHT` (mặc định 0.3): trọng số nhánh từ khóa so với ngữ nghĩa khi trộn kết quả. Để 1.0 thì từ phổ biến trong câu hỏi làm nhiễu kết quả (đã gặp trong test).

## Nhiều nguồn, mỗi chatbot một kho: Source + Collection

- **Source** = một hệ thống đẩy dữ liệu vào (blog, shop, ERP...). Mỗi source có `sourceId` và secret HMAC riêng, đẩy dữ liệu **một lần** vào kho chung.
- **Collection** = một chatbot. Là bộ luật lọc trên kho chung, có **link riêng và khóa riêng**.
  Luật gồm: `sourceIds`, `sourceTypes`, `languages`, `categories`, `tags`. Trong cùng một trường là OR, giữa các trường là AND, trường bỏ trống là không lọc.

```bash
# 1. Mỗi hệ thống nguồn: tạo source, nhận secret (hiện một lần)
curl -X POST localhost:3100/api/v1/admin/sources -H "X-Admin-Key: $ADMIN_API_KEY" -H "content-type: application/json"   -d '{"sourceId":"blog","name":"Blog"}'

# 2. Mỗi chatbot: tạo collection, nhận apiKey (hiện một lần)
curl -X PUT localhost:3100/api/v1/admin/collections/bot-ky-thuat -H "X-Admin-Key: $ADMIN_API_KEY" -H "content-type: application/json"   -d '{"name":"Bot kỹ thuật","rules":{"sourceIds":["blog"],"languages":["vi"]}}'
# => { "apiKey": "kb_...", "difyEndpointPath": "/api/v1/kb/bot-ky-thuat", "matchingArticles": 12 }
```

Trong Dify (External Knowledge API): **API Endpoint** = `http://<host>:3100/api/v1/kb/bot-ky-thuat`, **API Key** = `apiKey` ở trên.
`knowledge_id` Dify gửi lên bị bỏ qua vì phạm vi đã do collection quyết định. Khóa của bot A không đọc được kho của bot B.

- Luật rỗng bị từ chối vì collection sẽ đọc toàn bộ dữ liệu của mọi nguồn; muốn vậy phải gửi thêm `"allowAll": true`. Mỗi collection nên luôn có ít nhất `sourceIds`.
- Sửa luật: gọi lại `PUT` cùng slug (khóa giữ nguyên). Cấp khóa mới: `POST /api/v1/admin/collections/:slug/rotate-key` với body `{}` (khóa cũ hết hiệu lực ngay).
- Xem/xóa: `GET /api/v1/admin/collections`, `DELETE /api/v1/admin/collections/:slug`.
- Cách cũ vẫn dùng được: link chung `/retrieval` + `MCP_API_KEY` + `knowledge_id` = slug hoặc `all`.
- `tags` lấy từ `metadata.tags`, `category` từ trường `category`: khi đẩy bài cần gửi hai trường này nếu muốn lọc theo chúng.
- Các POST admin có `content-type: application/json` thì phải có body (gửi `{}` nếu không có gì).

## Xem nội dung kho kiến thức

**Đối tác xem dữ liệu của chính source mình** (ký HMAC như API đẩy; ký cả path + query string; không bao giờ thấy dữ liệu của bên khác):
- `GET /api/v1/ingest/articles?status=&language=&sourceType=&limit=&cursor=`: danh sách bài kèm trạng thái, phiên bản, số đoạn. Phân trang bằng `nextCursor`.
- `GET /api/v1/ingest/articles/:externalId?sourceType=&language=&includeVectors=true`: nội dung gốc + các đoạn đã chia (số thứ tự, mục, nội dung, độ dài) + `upToDate` (đoạn có khớp nội dung hiện tại không). `includeVectors=true` trả thêm vector embedding (giới hạn bài có tối đa 50 đoạn).
- `GET /api/v1/ingest/jobs/:id`: trạng thái xử lý một lần đẩy (chỉ job của source mình).

**Người quản lý chatbot** (`Authorization: Bearer <khóa collection>`):
- `GET /api/v1/kb/:slug/articles`: các bài chatbot này đang đọc được.
- `POST /api/v1/kb/:slug/search-preview` `{"query":"...","topK":5}`: gõ thử câu hỏi, xem đoạn nào được lấy, điểm tương đồng, thuộc bài nào, độ trễ. Dùng để chỉnh nội dung khi chatbot trả lời sai.

## Ký HMAC (phía Backend)

```
signature = hex(HMAC_SHA256(secret, `${timestamp}\n${nonce}\n${METHOD}\n${pathAndQuery}\n${rawBody}`))
headers: X-Source-Id, X-Timestamp (giây), X-Nonce (tùy chọn), X-Signature
```

Ví dụ Node/NestJS:

```ts
const body = JSON.stringify(payload);
const ts = Math.floor(Date.now() / 1000).toString();
const nonce = randomUUID();
const path = '/api/v1/ingest/articles';
const sig = createHmac('sha256', SECRET).update([ts, nonce, 'POST', path, body].join('\n')).digest('hex');
await fetch(BASE + path, { method: 'POST', body, headers: {
  'content-type': 'application/json', 'x-source-id': 'gst-cms', 'x-timestamp': ts, 'x-nonce': nonce, 'x-signature': sig } });
```

Xóa bài: `DELETE /api/v1/ingest/articles/:id?sourceType=article&version=<n>[&language=vi]` (ký cả query).

## Đẩy nguyên bản ghi (tên field tùy ý)

Không cần map field. Đưa nguyên JSON vào `items`, platform (`src/modules/ingestion/normalize.ts`) tự:
- tìm mã (`id`, `_id`, `sku`...), tiêu đề (`title`, `name`, `ten`...) và version (`version` hoặc `updatedAt`, lấy số lớn hơn; không có thì dùng giờ nhận);
- quét mọi field còn lại: chữ, số, danh sách, object lồng nhau, HTML, rich text (Lexical, Tiptap, EditorJS), JSON dạng chuỗi;
- bỏ field kỹ thuật (id, ngày tạo, slug, thứ tự...), tồn kho, và field nhạy cảm (password, token, email, phone, giá nhập...). **Field nội bộ có tên khác không tự nhận ra được, nguồn đừng gửi sang.**
- bản nháp/đã ẩn (`_status: draft`, `isActive: false`...) được lưu với `visibility=private` nên chatbot không đọc.

Giá trị song ngữ `{vi, en}` lấy theo `language` của item; muốn cả hai thì gửi hai item. Item đúng mẫu chuẩn (`title`, `content`, `version`, không có field lạ) được giữ nguyên.

## Với cms-base (BlogPost, Mongo, song ngữ)

- Mỗi ngôn ngữ gửi thành một item riêng: `{ id: "<_id>", language: "vi", title: title.vi, content: content.vi, ... }`.
- `version`: dùng `updatedAt.getTime()` (ms). Version đến ≤ version hiện có thì bị bỏ qua.
- Chỉ đẩy khi `status = published`; chuyển về draft hoặc xóa thì gọi DELETE (tombstone).
- Đưa `url`, `tags` vào `metadata` để MCP trả về làm trích dẫn.
- Gọi từ `create/update/delete/statusChangedByHand/importMany` của `BlogPostService` (hoặc điểm publish thật của `PublishingService`).

## Khác với bản thiết kế gốc (có chủ đích)

| Thiết kế gốc | Bản này | Lý do |
|---|---|---|
| Versioned index + atomic swap (`index_version`) | Embed ngoài transaction, rồi xóa-chèn chunk trong **một transaction** | Cùng một Postgres nên MVCC đã atomic; bỏ được cột version, bước cleanup và lỗi quên lọc version |
| Outbox → dispatcher → BullMQ/Redis | `ingestion_jobs` là queue; worker lấy job bằng `FOR UPDATE SKIP LOCKED`, retry + backoff | Bỏ Redis và dispatcher; vẫn bền vững. Thêm BullMQ sau nếu cần |
| Khóa `source_id+source_type+external_id` | Thêm `language` vào khóa | Nguồn có nội dung song ngữ |
| Chữ ký trên timestamp+nonce+body | Ký thêm method + path/query | Chống đổi tham số của DELETE |
| `sources.api_key_hash` | `sources.secret` | HMAC cần giá trị gốc; mã hóa cột hoặc dùng Secret Manager khi lên production |
| `POST /ingest/resync` | Chưa làm; Backend cứ gửi lại theo batch (idempotent nhờ `content_hash`) | Giai đoạn 4 |

## Chưa có / cần làm tiếp

- Nonce chống replay (hiện chỉ có cửa sổ timestamp), phân quyền theo người dùng (hiện MCP ép `visibility=public`), rerank, test tự động.
- Đổi model/chunking: tăng `PIPELINE_VERSION` rồi `POST /api/v1/admin/reindex`. Đổi số chiều vector cần DB mới (hoặc migration riêng).

## Swagger

Swagger UI: `GET /docs`, OpenAPI JSON: `GET /docs-json`. Tắt bằng `SWAGGER_ENABLED=false` (hoặc chặn ở reverse proxy). Nhóm API dùng HMAC không thử trực tiếp được trên UI vì cần ký theo từng request.

## Chạy bằng Docker (khuyên dùng trên VPS)

```
cp .env.example .env     # đổi ADMIN_API_KEY, MCP_API_KEY (DATABASE_URL và EMBEDDING_BASE_URL trong container tự ghi đè)
docker compose up -d --build
```

Cập nhật phiên bản mới: `git pull && docker compose up -d --build app`. Container tự chạy migration (`node dist/db/migrate.js`) mỗi lần khởi động rồi mới bật app; migration đã áp dụng thì bỏ qua.
Nếu embedding chạy ở máy/URL khác, đặt `EMBEDDING_BASE_URL_DOCKER` trong `.env`.

## Chat qua platform và widget nhúng (Dify ẩn phía sau)

Người dùng và website chỉ gọi platform; platform gọi Service API của Dify trong mạng nội bộ.

1. `.env`: `DIFY_BASE_URL` (Service API của Dify, kèm `/v1`), `ENCRYPTION_KEY` (chuỗi ngẫu nhiên dài, dùng để mã hóa khóa app Dify), `PUBLIC_BASE_URL` (địa chỉ công khai của platform, dùng để sinh mã nhúng).
2. Trong Dify: tạo app Chatbot, nối Knowledge tới collection như mục trên, mở API Access và tạo API Key.
3. Trang quản trị (`web`, cổng 3200): Chatbot (collection) → **Chat & nhúng**: dán khóa app Dify, khai báo website được phép nhúng, chỉnh tiêu đề, lời chào, màu; lưu rồi sao chép mã nhúng:
   ```html
   <script src="https://<platform>/widget.js" data-bot="<slug>" data-key="pk_..." defer></script>
   ```
4. Server khác gọi thẳng: `POST /api/v1/chat/<slug>` với `Authorization: Bearer <khóa bí mật của collection>`, body `{"message": "...", "conversationId": "...", "user": "..."}`.
   Mặc định trả SSE (`start`, `delta`, `replace`, `done`, `error`); `"stream": false` trả JSON một lần.

- Khóa công khai `pk_...` chỉ dùng được từ các Origin đã khai báo; giới hạn `CHAT_RATE_LIMIT_PER_MIN` câu hỏi mỗi phút cho một IP trên một chatbot (đếm trong bộ nhớ, mỗi instance một bộ đếm).
- Mọi câu hỏi, câu trả lời, token và thời gian xử lý được lưu; xem ở trang **Hội thoại**.

### Nối Dify (compose riêng) qua network `gst-net`

Service `app` của platform tham gia network `gst-net` với tên `gst-ai-app` (compose tự tạo network nếu chưa có).
Phía Dify: chép `deploy/dify/docker-compose.override.yml` vào thư mục docker của Dify rồi `docker compose up -d`; nginx của Dify có tên `dify-nginx` trên network chung.

- `.env` của platform: `DIFY_BASE_URL=http://dify-nginx/v1`
- Trong Dify, External Knowledge API: endpoint `http://gst-ai-app:3100/api/v1/kb/<slug>`, khóa của collection.
- Ẩn console Dify: trong `.env` của Dify đặt `EXPOSE_NGINX_PORT=127.0.0.1:8081`, `EXPOSE_NGINX_SSL_PORT=127.0.0.1:8443`, rồi vào bằng `ssh -L 8081:127.0.0.1:8081 user@vps` và mở http://localhost:8081.
