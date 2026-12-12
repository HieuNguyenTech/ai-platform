import { Icons } from '@/components/icons';
import { callAuth } from '@/lib/backend';
import { LoginForm } from './login-form';

async function needsSetup() {
  try {
    const r = await callAuth('status');
    return r.ok && (await r.json()).needsSetup === true;
  } catch {
    return false;
  }
}

export const metadata = { title: 'Đăng nhập' };

const FEATURES = [
  { icon: Icons.plug, text: 'Nhận bài từ CMS, website qua API có ký HMAC' },
  { icon: Icons.robot, text: 'Mỗi chatbot đọc đúng phần dữ liệu của nó' },
  { icon: Icons.messages, text: 'Nhúng chat vào website, Dify chạy phía sau' }
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const setup = await needsSetup();
  return (
    <main className='grid min-h-dvh lg:grid-cols-2'>
      <section className='bg-primary text-primary-foreground relative hidden flex-col justify-between overflow-hidden p-10 lg:flex'>
        <div className='absolute -top-24 -right-24 size-96 rounded-full bg-white/10 blur-3xl' />
        <div className='flex items-center gap-2 text-lg font-semibold'>
          <Icons.sparkles className='size-6' />
          GST AI Platform
        </div>
        <div className='relative grid gap-6'>
          <h2 className='text-3xl leading-tight font-semibold'>Một nơi quản lý dữ liệu và chatbot AI của bạn</h2>
          <ul className='grid gap-3'>
            {FEATURES.map((f) => (
              <li key={f.text} className='flex items-center gap-3 text-sm opacity-90'>
                <span className='flex size-8 items-center justify-center rounded-lg bg-white/15'>
                  <f.icon className='size-4' />
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <p className='text-xs opacity-70'>Trang quản trị nội bộ</p>
      </section>
      <section className='flex items-center justify-center p-6'>
        <LoginForm next={next} needsSetup={setup} />
      </section>
    </main>
  );
}
