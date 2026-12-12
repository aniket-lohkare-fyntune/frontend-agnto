import { useEffect, useRef, type ReactNode } from 'react';
import { Alert } from './Alert';
import { Button } from './Button';
import { Sheet, type SheetWidth } from './Sheet';

interface Props {
  title: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: () => void;
  submitting: boolean;
  /** Blocks submitting, e.g. while the form points the user elsewhere. */
  submitDisabled?: boolean;
  banner?: string;
  danger?: boolean;
  wide?: SheetWidth;
  /** Extra content in the footer, left of the buttons (e.g. a hint). */
  footerNote?: ReactNode;
  children: ReactNode;
}

/** A sheet holding one lead action form, with the submit button pinned to the bottom. */
export function FormSheet({ title, submitLabel, onClose, onSubmit, submitting, submitDisabled, banner, danger, wide, footerNote, children }: Props) {
  const bannerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (banner) bannerRef.current?.scrollIntoView({ block: 'nearest' });
  }, [banner]);
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      wide={wide}
      footer={
        <div className="flex flex-wrap items-center gap-3">
          {footerNote && <div className="w-full text-sm text-muted md:w-auto md:flex-1">{footerNote}</div>}
          <Button variant="secondary" size="lg" className="flex-1 md:flex-none" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} size="lg" className="flex-[2] md:ml-auto md:flex-none" loading={submitting} disabled={submitDisabled} onClick={onSubmit}>
            {submitLabel}
          </Button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitDisabled) onSubmit();
        }}
        className="flex flex-col gap-5"
        noValidate
      >
        {banner && <div ref={bannerRef}><Alert>{banner}</Alert></div>}
        {children}
      </form>
    </Sheet>
  );
}
