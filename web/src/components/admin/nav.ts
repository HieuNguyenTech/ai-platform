import { Icons } from '@/components/icons';

export type NavItem = { title: string; url: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean; platformOnly?: boolean };

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: '',
    items: [
      { title: 'Tổng quan', url: '/dashboard', icon: Icons.dashboard },
      { title: 'Thống kê', url: '/dashboard/analytics', icon: Icons.chart }
    ]
  },
  {
    label: 'Dữ liệu',
    items: [
      { title: 'Nguồn dữ liệu', url: '/dashboard/sources', icon: Icons.plug },
      { title: 'Job lỗi', url: '/dashboard/jobs', icon: Icons.warning, platformOnly: true }
    ]
  },
  {
    label: 'Chatbot',
    items: [
      { title: 'Chatbot', url: '/dashboard/collections', icon: Icons.robot },
      { title: 'Hội thoại', url: '/dashboard/chat', icon: Icons.messages },
      { title: 'Chưa trả lời được', url: '/dashboard/unanswered', icon: Icons.help },
      { title: 'Huấn luyện bot', url: '/dashboard/training', icon: Icons.school },
      { title: 'Kiểm thử bot', url: '/dashboard/evaluation', icon: Icons.flask },
      { title: 'Công cụ bot', url: '/dashboard/tools', icon: Icons.plug, platformOnly: true },
      { title: 'Bộ nhớ bot', url: '/dashboard/memory', icon: Icons.brain }
    ]
  },
  {
    label: 'Hệ thống',
    items: [
      { title: 'Doanh nghiệp', url: '/dashboard/tenants', icon: Icons.building, adminOnly: true, platformOnly: true },
      { title: 'Người dùng', url: '/dashboard/users', icon: Icons.user, adminOnly: true },
      { title: 'Nhật ký thao tác', url: '/dashboard/audit', icon: Icons.clock, adminOnly: true },
      { title: 'Tài khoản của tôi', url: '/dashboard/account', icon: Icons.lock }
    ]
  }
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function activeNav(pathname: string) {
  return [...NAV_ITEMS]
    .sort((a, b) => b.url.length - a.url.length)
    .find((i) => (i.url === '/dashboard' ? pathname === i.url : pathname.startsWith(i.url)));
}
