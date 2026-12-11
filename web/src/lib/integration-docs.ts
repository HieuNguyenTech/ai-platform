/** Sinh ví dụ tích hợp (đẩy bài, ký HMAC) đã điền sẵn thông tin của một nguồn. Secret luôn đọc từ biến môi trường. */
export type IntegrationInfo = {
  sourceId: string;
  sourceType: string;
  baseUrl: string;
  ingestPath: string;
};

export function samplePayload(i: IntegrationInfo) {
  return JSON.stringify(
    {
      sourceId: i.sourceId,
      sourceType: i.sourceType,
      items: [
        {
          id: '1234',
          language: 'vi',
          title: 'Kỹ thuật canh tác giống lúa GS55',
          content: '<h2>Gieo mạ</h2><p>Gieo mạ vào đầu vụ xuân, mật độ 30 kg/ha.</p>',
          summary: 'Tóm tắt ngắn của bài',
          category: 'Quy trình canh tác',
          visibility: 'public',
          metadata: { tags: ['lúa', 'GS55'], url: 'https://example.com/bai-viet/1234' },
          publishedAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-02T10:00:00.000Z',
          version: 1764669600000
        }
      ]
    },
    null,
    2
  );
}

/** Bản ghi nguyên gốc của hệ thống nguồn: tên field tùy ý, platform tự quét. */
export function rawSamplePayload(i: IntegrationInfo) {
  return JSON.stringify(
    {
      sourceId: i.sourceId,
      sourceType: 'product',
      items: [
        {
          id: '6a153e55',
          title: 'Lúa lai F1 GS55',
          specifications: [{ label: 'Thời gian sinh trưởng', value: '90 - 127 ngày' }],
          adaptationRegions: ['Miền Bắc', 'Tây Nguyên'],
          mua_vu: 'Vụ Xuân, vụ Hè',
          updatedAt: '2026-09-10T06:41:41.984Z'
        }
      ]
    },
    null,
    2
  );
}

export function nodeSample(i: IntegrationInfo) {
  return `// Node.js 18+ (không cần thư viện ngoài)
import { createHmac, randomUUID } from 'node:crypto';

const BASE_URL = '${i.baseUrl}';
const SOURCE_ID = '${i.sourceId}';
const SECRET = process.env.GST_AI_SECRET; // secret HMAC của nguồn, KHÔNG để trong code

function sign(method, pathAndQuery, body = '') {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomUUID();
  const signature = createHmac('sha256', SECRET)
    .update([timestamp, nonce, method, pathAndQuery, body].join('\\n'))
    .digest('hex');
  return {
    'x-source-id': SOURCE_ID,
    'x-timestamp': timestamp,
    'x-nonce': nonce,
    'x-signature': signature
  };
}

export async function pushArticles(items) {
  const path = '${i.ingestPath}';
  // Ký đúng chuỗi body sẽ gửi đi (không JSON.stringify lần thứ hai)
  const body = JSON.stringify({ sourceId: SOURCE_ID, sourceType: '${i.sourceType}', items });
  const res = await fetch(BASE_URL + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...sign('POST', path, body) },
    body
  });
  if (!res.ok) throw new Error(\`GST AI \${res.status}: \${await res.text()}\`);
  return res.json(); // { success, accepted, ignored, failed, items }
}

export async function deleteArticle(id, version, language = 'vi') {
  const path = \`${i.ingestPath}/\${encodeURIComponent(id)}?sourceType=${i.sourceType}&version=\${version}&language=\${language}\`;
  const res = await fetch(BASE_URL + path, { method: 'DELETE', headers: sign('DELETE', path) });
  if (!res.ok) throw new Error(\`GST AI \${res.status}: \${await res.text()}\`);
  return res.json();
}`;
}

export function phpSample(i: IntegrationInfo) {
  return `<?php
// PHP 7.4+ với ext-curl
const GST_BASE_URL = '${i.baseUrl}';
const GST_SOURCE_ID = '${i.sourceId}';

function gst_sign(string $method, string $pathAndQuery, string $body = ''): array {
    $secret = getenv('GST_AI_SECRET'); // secret HMAC của nguồn
    $timestamp = (string) time();
    $nonce = bin2hex(random_bytes(16));
    $payload = implode("\\n", [$timestamp, $nonce, $method, $pathAndQuery, $body]);
    return [
        'X-Source-Id: ' . GST_SOURCE_ID,
        'X-Timestamp: ' . $timestamp,
        'X-Nonce: ' . $nonce,
        'X-Signature: ' . hash_hmac('sha256', $payload, $secret),
    ];
}

function gst_push_articles(array $items): array {
    $path = '${i.ingestPath}';
    $body = json_encode(
        ['sourceId' => GST_SOURCE_ID, 'sourceType' => '${i.sourceType}', 'items' => $items],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );
    $ch = curl_init(GST_BASE_URL . $path);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $body, // gửi đúng chuỗi đã ký
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], gst_sign('POST', $path, $body)),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
    ]);
    $res = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($status >= 300) throw new RuntimeException("GST AI $status: $res");
    return json_decode($res, true);
}`;
}

export function pythonSample(i: IntegrationInfo) {
  return `# Python 3.8+ với requests
import hashlib, hmac, json, os, time, uuid
import requests

BASE_URL = "${i.baseUrl}"
SOURCE_ID = "${i.sourceId}"
SECRET = os.environ["GST_AI_SECRET"]  # secret HMAC của nguồn

def sign(method: str, path_and_query: str, body: str = "") -> dict:
    timestamp = str(int(time.time()))
    nonce = uuid.uuid4().hex
    payload = "\\n".join([timestamp, nonce, method, path_and_query, body])
    signature = hmac.new(SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return {"X-Source-Id": SOURCE_ID, "X-Timestamp": timestamp, "X-Nonce": nonce, "X-Signature": signature}

def push_articles(items: list) -> dict:
    path = "${i.ingestPath}"
    body = json.dumps({"sourceId": SOURCE_ID, "sourceType": "${i.sourceType}", "items": items}, ensure_ascii=False)
    res = requests.post(
        BASE_URL + path,
        data=body.encode("utf-8"),  # gửi đúng chuỗi đã ký
        headers={"Content-Type": "application/json", **sign("POST", path, body)},
        timeout=30,
    )
    res.raise_for_status()
    return res.json()`;
}

export function curlSample(i: IntegrationInfo) {
  return `# Bash + openssl: thử nhanh từ máy chủ nguồn
export GST_AI_SECRET='<secret>'
BODY='{"sourceId":"${i.sourceId}","sourceType":"${i.sourceType}","items":[{"id":"test-1","language":"vi","title":"Bài thử","content":"<p>Nội dung thử</p>","version":1}]}'
PATH_Q='${i.ingestPath}'
TS=$(date +%s); NONCE=$(openssl rand -hex 16)
SIG=$(printf '%s\\n%s\\n%s\\n%s\\n%s' "$TS" "$NONCE" POST "$PATH_Q" "$BODY" | openssl dgst -sha256 -hmac "$GST_AI_SECRET" | sed 's/^.* //')
# Gửi body qua stdin để byte gửi đi trùng với byte đã ký (an toàn với tiếng Việt)
printf '%s' "$BODY" | curl -s -X POST '${i.baseUrl}'"$PATH_Q" \\
  -H 'content-type: application/json' \\
  -H 'x-source-id: ${i.sourceId}' -H "x-timestamp: $TS" -H "x-nonce: $NONCE" -H "x-signature: $SIG" \\
  --data-binary @-`;
}
