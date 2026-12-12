import { MessageCircle, Phone } from 'lucide-react';
import { whatsappNumber } from '../../lib/format';

/** Call and WhatsApp straight from the phone; the two things an agent does most. */
export function ContactButtons({ mobile, size = 'md' }: { mobile?: string; size?: 'md' | 'lg' }) {
  if (!mobile) return null;
  const s = size === 'lg' ? 'size-12' : 'size-10';
  return (
    <div className="flex gap-2">
      <a href={`tel:${mobile}`} aria-label={`Call ${mobile}`} onClick={(e) => e.stopPropagation()} className={`grid ${s} place-items-center rounded-full border border-line text-brand hover:bg-brand-soft`}>
        <Phone className="size-[18px]" />
      </a>
      <a
        href={`https://wa.me/${whatsappNumber(mobile)}`}
        target="_blank"
        rel="noreferrer"
        aria-label={`WhatsApp ${mobile}`}
        onClick={(e) => e.stopPropagation()}
        className={`grid ${s} place-items-center rounded-full border border-line text-stage-done hover:bg-stage-done-soft`}
      >
        <MessageCircle className="size-[18px]" />
      </a>
    </div>
  );
}
