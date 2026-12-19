import { PALETTE_COLORS } from '@huddle/contracts';
import { ArrowRight, Download } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { downloadPng } from '../../components/invitation/download';
import { InvitationCard } from '../../components/InvitationCard';
import { Spinner, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { eventPath } from '../../lib/links';
import { NotFound } from '../NotFound';

/** Shareable e-invitation: the card, an RSVP button, and a download. The whole card and both buttons fit one screen. */
export function InvitePage() {
  const { slug = '' } = useParams();
  const toast = useToast();
  const { data: view, error, loading } = useLoad(() => api.publicEvent(slug), [slug]);
  const [saving, setSaving] = useState(false);
  const card = useRef<SVGSVGElement>(null);

  if (loading) return <Spinner />;
  if (error || !view) return <NotFound message="This invitation isn’t available." />;
  const c = PALETTE_COLORS[view.details.invitation.palette];
  const page = eventPath(slug, view.organization?.slug);

  async function save() {
    setSaving(true);
    try {
      await downloadPng(card.current!, `${slug}-invitation.png`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main
      className="flex min-h-svh flex-col items-center justify-center gap-5 p-4"
      style={{ background: `radial-gradient(circle at top, ${c.bg2}, ${c.bg})`, fontFamily: "'DM Sans Variable', sans-serif" }}
    >
      <InvitationCard
        ref={card}
        details={view.details}
        url={`${window.location.origin}${page}`}
        className="w-[min(100%,36rem,calc((100svh-7rem)*0.8))] min-w-[min(100%,17rem)] rounded-3xl shadow-2xl"
      />
      <div className="flex flex-wrap justify-center gap-2.5">
        <Link
          to={`${page}#register`}
          className="inline-flex items-center gap-2 rounded-full bg-[#fa461f] px-6 py-3 font-bold text-white transition-colors hover:bg-white hover:text-[#32142f]"
        >
          RSVP <ArrowRight className="size-4" />
        </Link>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="inline-flex items-center gap-2 rounded-full border border-white/40 px-5 py-3 font-bold text-white transition-colors hover:bg-white/15 disabled:opacity-60"
        >
          <Download className="size-4" /> Save image
        </button>
      </div>
    </main>
  );
}
