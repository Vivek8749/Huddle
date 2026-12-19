import { Copy, ExternalLink, Mail, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '../../../components/ui';

export function ShareDialog({
  eventUrl,
  onCopy,
  onClose,
  onEmail,
}: {
  eventUrl: string;
  onCopy: (url: string) => void;
  onClose: () => void;
  onEmail: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const inviteUrl = `${eventUrl}/invite`;

  useEffect(() => {
    ref.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const links = [
    { label: 'Public event page', hint: 'For everyone', url: eventUrl },
    { label: 'Guest invitation page', hint: 'For guests & special guests', url: inviteUrl },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-title"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#32142f]/70 p-4 backdrop-blur-sm sm:items-center"
    >
      <section
        ref={ref}
        tabIndex={-1}
        className="my-2 max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-[2rem] border border-[#ffa7c6] bg-[#fff2d9] p-5 text-[#32142f] shadow-2xl outline-none sm:my-8 sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#fa461f]">Your event is live</p>
            <h2 id="share-title" className="mt-1 text-3xl font-bold">
              Share the good news
            </h2>
            <p className="mt-2 text-sm text-[#32142f]/70">No sign-in is needed to view the page or RSVP.</p>
          </div>
          <button className="rounded-full p-2 hover:bg-[#ffa7c6]/40" onClick={onClose} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-6 space-y-3">
          {links.map((link) => (
            <div key={link.url} className="rounded-2xl border border-[#32142f]/10 bg-white/80 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{link.label}</p>
                  <p className="text-xs text-[#32142f]/60">{link.hint}</p>
                </div>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open ${link.label}`}
                  className="rounded-full p-2 text-[#fa461f] hover:bg-[#ffa7c6]/30"
                >
                  <ExternalLink className="size-4" />
                </a>
              </div>
              <p className="mt-2 break-all font-mono text-xs text-[#32142f]/75">{link.url}</p>
              <Button
                className="mt-3"
                variant="cue"
                size="sm"
                icon={<Copy className="size-4" />}
                onClick={() => onCopy(link.url)}
              >
                Copy {link.label.toLowerCase()}
              </Button>
            </div>
          ))}
        </div>
        <button
          className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#fa461f] hover:underline"
          onClick={onEmail}
        >
          <Mail className="size-4" /> Send email invitations
        </button>
      </section>
    </div>
  );
}
