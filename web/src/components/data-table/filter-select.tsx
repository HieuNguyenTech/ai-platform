'use client';

import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export const ALL = 'all';

/** Bộ lọc dạng chọn trên thanh công cụ của bảng; `ALL` = không lọc. */
export function FilterSelect({
  label,
  items,
  value,
  onChange
}: {
  label: string;
  items: { value: string; label: string }[];
  value: string | null | undefined;
  onChange: (value: string | null) => void;
}) {
  const all = [{ value: ALL, label }, ...items];
  return (
    <Select items={all} value={value ?? ALL} onValueChange={(next) => onChange(!next || next === ALL ? null : String(next))}>
      <SelectTrigger aria-label={label} className='min-w-40 rounded-[var(--console-radius-control)] data-[size=default]:h-9'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {all.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
