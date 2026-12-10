import { cookies } from 'next/headers';
import { AppSidebar } from '@/components/admin/app-sidebar';
import { ThemeModeToggle } from '@/components/themes/theme-mode-toggle';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const defaultOpen = (await cookies()).get('sidebar_state')?.value !== 'false';
  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={defaultOpen}>
        <AppSidebar />
        <SidebarInset>
          <header className='flex h-14 items-center gap-2 border-b px-4'>
            <SidebarTrigger />
            <Separator orientation='vertical' className='h-4' />
            <div className='flex-1' />
            <ThemeModeToggle />
          </header>
          <div className='flex flex-1 flex-col gap-6 p-4 md:p-6'>{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
