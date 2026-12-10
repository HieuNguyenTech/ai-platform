'use client';

import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';

/** Hiện secret/khóa đúng một lần sau khi tạo; đóng là không xem lại được. */
export function SecretDialog({
  title,
  value,
  extra,
  onClose
}: {
  title: string;
  value: string | null;
  extra?: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!value} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Chỉ hiển thị một lần. Hãy sao chép và lưu lại trước khi đóng.
          </DialogDescription>
        </DialogHeader>
        <code className='bg-muted block rounded-md p-3 text-sm break-all'>{value}</code>
        {extra}
        <DialogFooter>
          <Button
            variant='outline'
            onClick={() => {
              void navigator.clipboard.writeText(value ?? '');
              toast.success('Đã sao chép');
            }}
          >
            Sao chép
          </Button>
          <Button onClick={onClose}>Đã lưu, đóng</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
