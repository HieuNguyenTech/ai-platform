'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icons } from '@/components/icons';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail
} from '@/components/ui/sidebar';
import { logout } from '@/app/login/actions';
import { useMe } from '@/hooks/use-me';
import { ROLE_LABEL } from '@/lib/api';
import { activeNav, NAV_GROUPS } from './nav';

export function AppSidebar() {
  const active = activeNav(usePathname());
  const me = useMe().data;
  const groups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => (!i.adminOnly || me?.role === 'admin') && !(i.platformOnly && me?.tenantId)) })).filter((g) => g.items.length);
  return (
    <Sidebar collapsible='icon' variant='inset' className='[&_[data-slot=sidebar-inner]]:border-border/70'>
      <SidebarHeader className='px-2 pb-2'>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size='lg' render={<Link href='/dashboard' />}>
              <div className='bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md text-sm font-semibold'>
                G
              </div>
              <div className='grid leading-tight'>
                <span className='font-medium'>GST AI Platform</span>
                <span className='text-muted-foreground text-xs'>Quản trị</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label || 'main'} className='px-2 py-2'>
            {group.label && <SidebarGroupLabel className='px-2 text-[0.68rem] font-medium tracking-wide'>{group.label}</SidebarGroupLabel>}
            <SidebarMenu>
              {group.items.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton className='h-9 rounded-md' tooltip={item.title} isActive={active?.url === item.url} render={<Link href={item.url} />}>
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        {me && (
          <div className='text-muted-foreground border-border/70 mb-1 border-t px-2 pt-3 text-xs group-data-[collapsible=icon]:hidden'>
            <span className='text-foreground block truncate font-medium'>{me.name}</span>
            {me.tenantId || me.role !== 'admin' ? ROLE_LABEL[me.role] : 'Super admin'}
            {me.tenantName && <span className='block truncate'>{me.tenantName}</span>}
          </div>
        )}
        <form action={logout}>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton type='submit' tooltip='Đăng xuất'>
                <Icons.logout />
                <span>Đăng xuất</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </form>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
