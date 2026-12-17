'use client';

import Link from 'next/link';
import { Fragment } from 'react';
import { usePathname } from 'next/navigation';
import { ThemeModeToggle } from '@/components/themes/theme-mode-toggle';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { activeNav } from './nav';

export function AppHeader() {
  const pathname = usePathname();
  const active = activeNav(pathname);
  const crumbs: { label: string; href: string }[] = [];
  if (active && pathname !== active.url) {
    let href = active.url;
    for (const seg of pathname.slice(active.url.length + 1).split('/')) {
      href += '/' + seg;
      if (seg === 'articles') continue;
      crumbs.push({ label: /^\d+$/.test(seg) ? `Bài #${seg}` : seg === 'new' ? 'Thêm mới' : decodeURIComponent(seg), href });
    }
  }
  return (
    <header className='bg-background/95 sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b px-4 backdrop-blur-sm lg:px-6'>
      <SidebarTrigger aria-label='Mở thanh điều hướng' className='-ms-1' />
      <Separator orientation='vertical' className='me-1 h-4' />
      <Breadcrumb>
        <BreadcrumbList>
          {active && (
            <BreadcrumbItem>
              {crumbs.length ? (
                <BreadcrumbLink render={<Link href={active.url} />}>{active.title}</BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{active.title}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          )}
          {crumbs.map((c, i) => (
            <Fragment key={c.href}>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                {i === crumbs.length - 1 ? (
                  <BreadcrumbPage>{c.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink render={<Link href={c.href} />}>{c.label}</BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className='flex-1' />
      <div className='flex items-center gap-1'>
        <ThemeModeToggle />
      </div>
    </header>
  );
}
