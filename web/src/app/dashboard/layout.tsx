import { cookies } from 'next/headers';
import { AppHeader } from '@/components/admin/app-header';
import { AppSidebar } from '@/components/admin/app-sidebar';
import { ConfirmProvider } from '@/components/admin/confirm';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const defaultOpen = (await cookies()).get('sidebar_state')?.value !== 'false';
  return (
    <TooltipProvider>
      <ConfirmProvider>
        <SidebarProvider defaultOpen={defaultOpen}>
          <AppSidebar />
          <SidebarInset className='bg-muted/30'>
            <AppHeader />
            <main className='mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-8'>{children}</main>
          </SidebarInset>
        </SidebarProvider>
      </ConfirmProvider>
    </TooltipProvider>
  );
}
