import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSse } from './chat.service';

const stream = (parts: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(new TextEncoder().encode(p));
      c.close();
    },
  });

async function collect(parts: string[]) {
  const out: any[] = [];
  for await (const ev of readSse(stream(parts))) out.push(ev);
  return out;
}

test('readSse: ghép sự kiện bị cắt ngang giữa các chunk, kể cả ký tự tiếng Việt', async () => {
  const full = 'data: {"event":"message","answer":"Dạ, em"}\n\ndata: {"event":"message_end"}\n\n';
  const bytes = new TextEncoder().encode(full);
  const mid = 30; // cắt giữa chừng một ký tự nhiều byte
  const out: any[] = [];
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes.slice(0, mid));
      c.enqueue(bytes.slice(mid));
      c.close();
    },
  });
  for await (const ev of readSse(body)) out.push(ev);
  assert.deepEqual(out.map((e) => e.event), ['message', 'message_end']);
  assert.equal(out[0].answer, 'Dạ, em');
});

test('readSse: khối cuối không có dòng trống kết thúc vẫn được đọc', async () => {
  const out = await collect(['data: {"event":"message","answer":"a"}\n\ndata: {"event":"message_end"}']);
  assert.deepEqual(out.map((e) => e.event), ['message', 'message_end']);
});

test('readSse: bỏ qua dòng không phải JSON và ping', async () => {
  const out = await collect(['event: ping\n\ndata: not-json\n\ndata: {"event":"message","answer":"x"}\n\n']);
  assert.equal(out.length, 1);
});
