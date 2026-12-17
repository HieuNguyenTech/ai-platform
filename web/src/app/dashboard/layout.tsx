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
          <SidebarInset>
            <AppHeader />
            <main className='console-stack mx-auto flex w-full max-w-[var(--console-content-max)] flex-1 px-4 py-5 md:px-6 md:py-6 lg:px-8 lg:py-8'>{children}</main>
          </SidebarInset>
        </SidebarProvider>
      </ConfirmProvider>
    </TooltipProvider>
  );
}
