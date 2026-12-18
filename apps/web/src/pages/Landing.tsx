import { ArrowRight, BellRing, CheckCheck, Link2, MessageSquareText } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { signIn } from '../lib/auth';

const STEPS = [
  {
    icon: MessageSquareText,
    title: 'Describe it',
    text: 'Tell the assistant about your event in plain words. It drafts the page: schedule, venues, entrances, access details.',
  },
  {
    icon: Link2,
    title: 'Publish one link',
    text: 'Share the guest link and an e-invitation with a QR code. Guests register on the same page.',
  },
  {
    icon: BellRing,
    title: 'Change it once',
    text: '“Move the acapella indoors.” Review what changes, publish, and the same link updates. Guests and crew get a notice.',
  },
  {
    icon: CheckCheck,
    title: 'Know it landed',
    text: 'See which guests and crew members confirmed the change, so nobody waits at the wrong door in the cold.',
  },
];

const AWS = ['Amazon Bedrock (Nova)', 'AWS Lambda', 'Amazon API Gateway', 'Amazon DynamoDB', 'Amazon EventBridge', 'Amazon SES', 'Amazon Polly', 'Amazon Cognito', 'Amazon S3 + CloudFront', 'AWS SAM'];

export function Landing() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-40 left-1/2 size-[640px] -translate-x-1/2 rounded-full bg-cue-500/20 blur-3xl" />
        <nav className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
          <Logo light />
          <Button variant="secondary" size="sm" onClick={() => void signIn('/app')}>
            Organizer sign in
          </Button>
        </nav>
        <section className="relative mx-auto max-w-4xl px-6 pt-16 pb-24 text-center">
          <p className="mb-4 text-sm font-semibold tracking-[0.25em] text-cue-400 uppercase">For festivals, conferences, weddings</p>
          <h1 className="font-display text-5xl leading-[1.05] font-bold sm:text-6xl">
            Plans change.
            <br />
            Your guests stay <span className="text-cue-400">in the loop</span>.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-300">
            Create an event by chatting with an AI assistant, share one link, and update it as things change. When a performance
            moves indoors, guests see the new venue on the link they already have, and staff get their instructions.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Button variant="cue" size="lg" icon={<ArrowRight className="size-5" />} onClick={() => void signIn('/app')}>
              Create an event
            </Button>
          </div>
        </section>
      </div>

      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-cue-500/15 text-cue-400">
                <Icon className="size-5" />
              </span>
              <span className="text-xs font-semibold text-slate-400">Step {i + 1}</span>
            </div>
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{text}</p>
          </div>
        ))}
      </section>

      <footer className="border-t border-white/10">
        <div className="mx-auto max-w-6xl px-6 py-8">
          <p className="mb-3 text-xs font-semibold tracking-widest text-slate-500 uppercase">Runs on AWS</p>
          <div className="flex flex-wrap gap-2">
            {AWS.map((s) => (
              <span key={s} className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">
                {s}
              </span>
            ))}
          </div>
          <p className="mt-6 text-xs text-slate-500">Built by team chmod 777 for Winter Hacks 2026.</p>
        </div>
      </footer>
    </div>
  );
}
