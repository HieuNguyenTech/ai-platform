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
    <Sidebar collapsible='icon' variant='inset'>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size='lg' render={<Link href='/dashboard' />}>
              <div className='bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg'>
                <Icons.sparkles className='size-4' />
              </div>
              <div className='grid leading-tight'>
                <span className='font-semibold'>GST AI Platform</span>
                <span className='text-muted-foreground text-xs'>Quản trị</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label || 'main'}>
            {group.label && <SidebarGroupLabel>{group.label}</SidebarGroupLabel>}
            <SidebarMenu>
              {group.items.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton tooltip={item.title} isActive={active?.url === item.url} render={<Link href={item.url} />}>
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
          <div className='text-muted-foreground px-2 text-xs group-data-[collapsible=icon]:hidden'>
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
