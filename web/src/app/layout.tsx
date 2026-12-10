import type { Metadata } from 'next';
import { QueryProvider } from '@/components/admin/query-provider';
import { fontVariables } from '@/components/themes/font.config';
import ThemeProvider from '@/components/themes/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: { default: 'GST AI Platform', template: '%s | GST AI Platform' },
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang='vi' className={fontVariables} suppressHydrationWarning>
      <body className='bg-background font-sans antialiased'>
        <ThemeProvider attribute='class' defaultTheme='light' enableSystem disableTransitionOnChange>
          <QueryProvider>
            <Toaster />
            {children}
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
