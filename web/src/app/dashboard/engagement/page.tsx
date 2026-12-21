'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

type Conversation = { id:string; collection_slug:string; user_ref:string|null; channel:string; status:string; handover_mode:string; assigned_user:string|null; updated_at:string };
type Detail = Conversation & { messages:{id:string;query:string;answer:string;sender_type:string;created_at:string;status:string}[] };

export default function EngagementPage() {
  const [selected,setSelected]=useState<string|null>(null); const [text,setText]=useState(''); const qc=useQueryClient();
  const list=useQuery({queryKey:['engagement-conversations'],queryFn:()=>api<Conversation[]>('engagement/conversations')});
  const detail=useQuery({queryKey:['engagement-conversation',selected],queryFn:()=>api<Detail>(`engagement/conversations/${selected}`),enabled:!!selected});
  const action=useMutation({mutationFn:({path,body}:{path:string;body:any})=>api(path,{method:'POST',body}),onSuccess:()=>{qc.invalidateQueries({queryKey:['engagement']});setText('');}});
  return <div className='flex min-h-[calc(100vh-8rem)] flex-col gap-4'>
    <div><h1 className='text-2xl font-semibold'>Customer Engagement</h1><p className='text-muted-foreground'>Hộp thư tập trung từ Website Chat hiện tại</p></div>
    <div className='grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(280px,360px)_1fr]'>
      <section className='overflow-auto rounded-xl border bg-card'>{list.isLoading&&<p className='p-4 text-sm'>Đang tải...</p>}{list.data?.map(c=><button key={c.id} onClick={()=>setSelected(c.id)} className={`block w-full border-b p-4 text-left hover:bg-muted ${selected===c.id?'bg-muted':''}`}><div className='flex justify-between'><b>{c.user_ref||'Khách ẩn danh'}</b><span className='text-xs'>{c.status}</span></div><div className='text-muted-foreground mt-1 text-xs'>{c.channel} · {c.handover_mode==='human'?'Nhân viên':'AI'}</div><div className='text-muted-foreground mt-1 truncate text-xs'>{c.collection_slug}</div></button>)}</section>
      <section className='flex min-h-[500px] flex-col rounded-xl border bg-card'>{!detail.data?<div className='text-muted-foreground m-auto'>Chọn một hội thoại</div>:<><div className='border-b p-4'><div className='flex justify-between'><div><h2 className='font-semibold'>{detail.data.user_ref||'Khách ẩn danh'}</h2><p className='text-muted-foreground text-xs'>{detail.data.channel} · {detail.data.status} · {detail.data.handover_mode}</p></div><div className='flex gap-2'><button className='rounded border px-2 py-1 text-xs' onClick={()=>action.mutate({path:`engagement/conversations/${selected}/handover`,body:{mode:detail.data.handover_mode==='human'?'ai':'human'}})}>{detail.data.handover_mode==='human'?'Trả AI':'Tiếp quản'}</button><button className='rounded border px-2 py-1 text-xs' onClick={()=>action.mutate({path:`engagement/conversations/${selected}/status`,body:{status:detail.data.status==='closed'?'open':'closed'}})}>{detail.data.status==='closed'?'Mở lại':'Đóng'}</button></div></div></div><div className='flex-1 space-y-3 overflow-auto p-4'>{detail.data.messages.map(m=><div key={m.id} className={`rounded-lg p-3 text-sm ${m.sender_type==='agent'?'ml-10 bg-primary/10':'mr-10 bg-muted'}`}><div className='mb-1 text-xs font-medium'>{m.sender_type==='agent'?'Nhân viên':m.sender_type==='ai'?'AI':'Khách hàng'}</div><div>{m.sender_type==='agent'?m.answer:m.query||m.answer}</div></div>)}</div><form className='border-t p-4' onSubmit={e=>{e.preventDefault();if(text.trim())action.mutate({path:`engagement/conversations/${selected}/messages`,body:{content:text}})}}><div className='flex gap-2'><input value={text} onChange={e=>setText(e.target.value)} className='min-w-0 flex-1 rounded-lg border bg-transparent px-3 py-2 text-sm' placeholder='Nhập phản hồi...' /><button className='rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground' disabled={action.isPending}>Gửi</button></div></form></>}</section>
    </div>
  </div>;
}
