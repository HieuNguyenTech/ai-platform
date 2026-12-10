'use client';

/**
 * A script that runs while the HTML is parsed, before hydration. When React renders it again in the
 * browser it is inert, which also avoids React's "Encountered a script tag" warning.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
