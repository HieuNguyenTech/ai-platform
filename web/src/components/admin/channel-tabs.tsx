'use client';

import { cn } from '@/lib/utils';
import styles from './channel-tabs.module.css';

export type ChannelTabValue = 'zalo' | 'facebook' | 'api';

const tabs: { value: ChannelTabValue; label: string }[] = [
  { value: 'zalo', label: 'Zalo OA' },
  { value: 'facebook', label: 'Facebook Messenger' },
  { value: 'api', label: 'API trực tiếp' }
];

export function ChannelTabs({ value, onChange }: { value: ChannelTabValue; onChange: (value: ChannelTabValue) => void }) {
  return <div className={styles.channelTabs} role='tablist' aria-label='Kênh kết nối'>
    {tabs.map((tab) => <button key={tab.value} type='button' role='tab' aria-selected={value === tab.value} onClick={() => onChange(tab.value)} className={cn(styles.channelTabsItem, value === tab.value && styles.channelTabsItemActive)}>
      {tab.label}
    </button>)}
  </div>;
}
