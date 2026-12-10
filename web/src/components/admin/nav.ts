import { Icons } from '@/components/icons';

export const NAV_GROUPS = [
  {
    label: '',
    items: [{ title: 'Tổng quan', url: '/dashboard', icon: Icons.dashboard }]
  },
  {
    label: 'Dữ liệu',
    items: [
      { title: 'Nguồn dữ liệu', url: '/dashboard/sources', icon: Icons.plug },
      { title: 'Job lỗi', url: '/dashboard/jobs', icon: Icons.warning }
    ]
  },
  {
    label: 'Chatbot',
    items: [
      { title: 'Chatbot', url: '/dashboard/collections', icon: Icons.robot },
      { title: 'Hội thoại', url: '/dashboard/chat', icon: Icons.messages }
    ]
  }
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function activeNav(pathname: string) {
  return [...NAV_ITEMS]
    .sort((a, b) => b.url.length - a.url.length)
    .find((i) => (i.url === '/dashboard' ? pathname === i.url : pathname.startsWith(i.url)));
}
