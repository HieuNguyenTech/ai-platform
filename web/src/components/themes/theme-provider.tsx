'use client';

import { ThemeProvider as NextThemesProvider, ThemeProviderProps } from 'next-themes';

export default function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      {...props}
      // Its script only has to run from the server HTML; see `InlineScript`.
      scriptProps={typeof window === 'undefined' ? undefined : { type: 'text/plain' }}
    >
      {children}
    </NextThemesProvider>
  );
}
