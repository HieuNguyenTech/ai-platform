'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Me } from '@/lib/api';

/** Người đang đăng nhập (tên, vai trò). */
export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('me'), staleTime: 60_000 });
}
