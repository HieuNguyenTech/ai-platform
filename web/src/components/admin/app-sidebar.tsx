'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icons } from '@/components/icons';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar';
import { logout } from '@/app/login/actions';

const NAV = [
  { title: 'Tổng quan', url: '/dashboard', icon: Icons.dashboard },
  { title: 'Nguồn dữ liệu', url: '/dashboard/sources', icon: Icons.database },
  { title: 'Chatbot (collection)', url: '/dashboard/collections', icon: Icons.chat },
  { title: 'Hội thoại', url: '/dashboard/chat', icon: Icons.send },
  { title: 'Job lỗi', url: '/dashboard/jobs', icon: Icons.warning }
];

export function AppSidebar() {
  const pathname = usePathname();
  return (
    <Sidebar collapsible='icon'>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size='lg' render={<Link href='/dashboard' />}>
              <Icons.sparkles />
              <span className='font-semibold'>GST AI Platform</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {NAV.map((item) => (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton
                  tooltip={item.title}
                  isActive={
                    item.url === '/dashboard' ? pathname === item.url : pathname.startsWith(item.url)
                  }
                  render={<Link href={item.url} />}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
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
    </Sidebar>
  );
}
