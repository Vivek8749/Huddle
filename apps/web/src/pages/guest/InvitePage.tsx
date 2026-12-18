import { PALETTE_COLORS } from '@huddle/contracts';
import { ArrowRight, Download } from 'lucide-react';
import { useRef } from 'react';
import { Link, useParams } from 'react-router';
import { downloadPng, InvitationCard } from '../../components/InvitationCard';
import { Button, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { eventPath } from '../../lib/links';
import { NotFound } from '../NotFound';

/** Shareable e-invitation: the card, an RSVP button, and a download. */
export function InvitePage() {
  const { slug = '' } = useParams();
  const { data: view, error, loading } = useLoad(() => api.publicEvent(slug), [slug]);
  const svgRef = useRef<SVGSVGElement>(null);

  if (loading) return <Spinner />;
  if (error || !view) return <NotFound message="This invitation isn’t available." />;
  const c = PALETTE_COLORS[view.details.invitation.palette];
  const eventUrl = `${window.location.origin}${eventPath(slug, view.organization?.slug)}`;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-10" style={{ background: `radial-gradient(circle at top, ${c.bg2}, ${c.bg})` }}>
      <InvitationCard ref={svgRef} details={view.details} url={eventUrl} className="w-full max-w-md rounded-3xl shadow-2xl" />
      <div className="flex flex-wrap justify-center gap-3">
        <Link to={`${eventPath(slug, view.organization?.slug)}#register`} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-slate-900 hover:bg-slate-100">
          RSVP & live details <ArrowRight className="size-4" />
        </Link>
        <Button variant="secondary" size="lg" icon={<Download className="size-4" />} onClick={() => void downloadPng(svgRef.current!, `${slug}-invitation.png`)}>
          Save image
        </Button>
      </div>
    </div>
  );
}
