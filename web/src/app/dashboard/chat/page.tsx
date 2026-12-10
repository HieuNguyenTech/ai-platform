'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/admin/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { api, formatDate, type ChatMessage, type ChatStats, type Collection } from '@/lib/api';

type Turn = Pick<ChatMessage, 'id' | 'query' | 'answer' | 'status' | 'errorMessage' | 'createdAt'>;

function Transcript({ id, onClose }: { id: string | null; onClose: () => void }) {
  const turns = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api<Turn[]>(`chat/conversations/${id}`),
    enabled: !!id
  });
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>Cuộc trò chuyện</DialogTitle>
          <DialogDescription className='font-mono text-xs'>{id}</DialogDescription>
        </DialogHeader>
        <div className='grid gap-3'>
          {turns.data?.map((t) => (
            <div key={t.id} className='grid gap-2'>
              <div className='bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap'>
                {t.query}
              </div>
              <div className='bg-muted max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap'>
                {t.answer || <span className='text-muted-foreground italic'>(không có câu trả lời)</span>}
                {t.status === 'error' && <p className='text-destructive mt-1 text-xs'>Lỗi: {t.errorMessage}</p>}
              </div>
              <p className='text-muted-foreground text-xs'>{formatDate(t.createdAt)}</p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ChatLogPage() {
  const [slug, setSlug] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const collections = useQuery({ queryKey: ['collections'], queryFn: () => api<Collection[]>('collections') });
  const stats = useQuery({ queryKey: ['chat-stats'], queryFn: () => api<ChatStats[]>('chat/stats') });
  const messages = useQuery({
    queryKey: ['chat-messages', slug],
    queryFn: () => api<ChatMessage[]>(`chat/messages?limit=100${slug ? `&slug=${encodeURIComponent(slug)}` : ''}`),
    refetchInterval: 15_000
  });

  return (
    <>
      <PageHeader title='Hội thoại' description='Câu hỏi người dùng gửi qua widget và API chat. Bấm một dòng để xem cả cuộc trò chuyện.' />
      <Card>
        <CardHeader>
          <CardTitle>30 ngày gần nhất</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Chatbot</TableHead>
                <TableHead className='text-right'>Cuộc trò chuyện</TableHead>
                <TableHead className='text-right'>Câu hỏi</TableHead>
                <TableHead className='text-right'>Lỗi</TableHead>
                <TableHead className='text-right'>Token</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className='text-muted-foreground text-center'>Chưa có hội thoại nào</TableCell>
                </TableRow>
              )}
              {stats.data?.map((s) => (
                <TableRow key={s.slug}>
                  <TableCell className='font-mono text-sm'>{s.slug}</TableCell>
                  <TableCell className='text-right tabular-nums'>{s.conversations}</TableCell>
                  <TableCell className='text-right tabular-nums'>{s.messages}</TableCell>
                  <TableCell className='text-right tabular-nums'>{s.errors}</TableCell>
                  <TableCell className='text-right tabular-nums'>{s.totalTokens.toLocaleString('vi-VN')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between gap-4'>
          <CardTitle>100 câu hỏi gần nhất</CardTitle>
          <NativeSelect value={slug} onChange={(e) => setSlug(e.target.value)} aria-label='Lọc theo chatbot'>
            <NativeSelectOption value=''>Tất cả chatbot</NativeSelectOption>
            {collections.data?.map((c) => (
              <NativeSelectOption key={c.slug} value={c.slug}>{c.name}</NativeSelectOption>
            ))}
          </NativeSelect>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Thời gian</TableHead>
                <TableHead>Chatbot</TableHead>
                <TableHead>Câu hỏi</TableHead>
                <TableHead>Trả lời</TableHead>
                <TableHead>Kênh</TableHead>
                <TableHead className='text-right'>Token</TableHead>
                <TableHead className='text-right'>Thời gian xử lý</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {messages.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className='text-muted-foreground text-center'>Chưa có câu hỏi nào</TableCell>
                </TableRow>
              )}
              {messages.data?.map((m) => (
                <TableRow key={m.id} className='cursor-pointer' onClick={() => setOpen(m.conversationId)}>
                  <TableCell className='whitespace-nowrap'>{formatDate(m.createdAt)}</TableCell>
                  <TableCell className='font-mono text-xs'>{m.slug}</TableCell>
                  <TableCell className='max-w-56 truncate' title={m.query}>{m.query}</TableCell>
                  <TableCell className='max-w-72 truncate' title={m.answer}>
                    {m.status === 'error' ? (
                      <Badge variant='destructive' title={m.errorMessage ?? ''}>Lỗi</Badge>
                    ) : (
                      m.answer
                    )}
                  </TableCell>
                  <TableCell>
                    <span title={m.origin ?? ''}>{m.channel === 'widget' ? 'Widget' : 'API'}</span>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{m.totalTokens ?? '—'}</TableCell>
                  <TableCell className='text-right tabular-nums'>{m.latencyMs != null ? `${(m.latencyMs / 1000).toFixed(1)}s` : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {messages.error && <p className='text-destructive mt-2 text-sm'>{messages.error.message}</p>}
        </CardContent>
      </Card>
      <Transcript id={open} onClose={() => setOpen(null)} />
    </>
  );
}
