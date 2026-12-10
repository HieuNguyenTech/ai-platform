import { Be_Vietnam_Pro, Geist_Mono } from 'next/font/google';

import { cn } from '@/lib/utils';

const fontSans = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-be-vietnam'
});

const fontMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono'
});

export const fontVariables = cn(fontSans.variable, fontMono.variable);
