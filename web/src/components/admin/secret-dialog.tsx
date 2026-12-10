'use client';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Icons } from '@/components/icons';
import { CopyField } from './copy';

/** Hiện một khóa vừa tạo; nhắc người dùng lưu lại trước khi đóng. */
export function SecretDialog({
  title,
  value,
  description,
  extra,
  onClose
}: {
  title: string;
  value: string | null;
  description?: React.ReactNode;
  extra?: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!value} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <Alert>
          <Icons.key />
          <AlertDescription>Hãy sao chép và lưu ở nơi an toàn. Không gửi khóa này qua chat hay email.</AlertDescription>
        </Alert>
        <CopyField value={value} multiline />
        {extra}
        <DialogFooter>
          <Button onClick={onClose}>Tôi đã lưu</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
