import { type Brief, NEEDS, type Need, type OrganizerEventView, type PublishPreview } from '@huddle/contracts';
import { AlertTriangle, Bell, CheckCircle2, Mail, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, ErrorNote, Modal, Spinner } from '../../../components/ui';
import { api } from '../../../lib/api';

/**
 * Review before publishing. For updates: the code-computed list of changes, the AI-drafted
 * notice (editable), and who will be told. Nothing is sent until "Publish".
 */
export function PublishDialog({
  view,
  onClose,
  onPublished,
}: {
  view: OrganizerEventView;
  onClose: () => void;
  onPublished: (next: OrganizerEventView, notified: boolean) => void;
}) {
  const id = view.event.id;
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .previewPublish(id)
      .then((p) => {
        setPreview(p);
        setBrief(p.brief);
      })
      .catch((err: Error) => setError(err.message));
  }, [id]);

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      const shouldNotify = !preview!.firstPublish && notify;
      onPublished(
        await api.publish(id, { brief, notify: shouldNotify }),
        shouldNotify && preview!.audience.guests + preview!.audience.staff > 0,
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const title = preview?.firstPublish ? 'Publish your event page' : 'Review update before publishing';
  const eventUrl = view.guestUrl;

  return (
    <Modal title={title} onClose={onClose} wide>
      {!preview && !error && (
        <Spinner
          label={view.event.version > 0 ? 'Comparing versions and drafting the notice…' : 'Checking your draft…'}
        />
      )}
      {error && <ErrorNote error={error} />}
      {preview && (
        <div className="space-y-6">
          {preview.validationErrors.length > 0 && (
            <ErrorNote error={`Fix these first: ${preview.validationErrors.join('; ')}`} />
          )}

          {preview.firstPublish ? (
            <div className="flex gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="size-5 shrink-0" />
              <p>
                Your page goes live at <strong className="break-all">{eventUrl}</strong>. That link stays the same
                forever: when you change something later, guests see it there and registered guests get a notice.
              </p>
            </div>
          ) : (
            <>
              <section>
                <h3 className="label">What changes for guests</h3>
                <ul className="space-y-2">
                  {preview.changes.map((c, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                      {c.critical ? (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-cue-600" />
                      ) : (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-slate-400" />
                      )}
                      <span className="flex-1">{c.text}</span>
                      {c.field === 'accessibility' ? (
                        <Badge tone="blue">Access</Badge>
                      ) : (
                        c.critical && <Badge tone="amber">Time / place</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              {brief && (
                <section className="space-y-3">
                  <h3 className="label flex items-center gap-1.5">
                    <Mail className="size-3.5" /> Notice (drafted by AI, edit freely)
                  </h3>
                  <input
                    className="input font-semibold"
                    value={brief.headline}
                    onChange={(e) => setBrief({ ...brief, headline: e.target.value })}
                    aria-label="Headline"
                  />
                  <textarea
                    className="input min-h-24"
                    value={brief.guestMessage}
                    onChange={(e) => setBrief({ ...brief, guestMessage: e.target.value })}
                    aria-label="Message to guests"
                  />
                  <div>
                    <label className="label" htmlFor="access-note">
                      Accessibility note (sent to guests who asked for access support)
                    </label>
                    <textarea
                      id="access-note"
                      className="input min-h-16"
                      value={brief.accessibilityNote}
                      onChange={(e) => setBrief({ ...brief, accessibilityNote: e.target.value })}
                    />
                  </div>
                  {brief.staffInstructions.length > 0 && (
                    <div className="space-y-2">
                      <p className="label">Crew instructions by role</p>
                      {brief.staffInstructions.map((s, i) => (
                        <div key={s.role} className="rounded-xl border border-cue-100 bg-cue-50 p-3">
                          <p className="mb-1 text-xs font-bold text-cue-700">{s.role}</p>
                          <textarea
                            className="input min-h-16 bg-white"
                            value={s.instruction}
                            aria-label={`Instruction for ${s.role}`}
                            onChange={(e) =>
                              setBrief({
                                ...brief,
                                staffInstructions: brief.staffInstructions.map((x, j) =>
                                  j === i ? { ...x, instruction: e.target.value } : x,
                                ),
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              <section className="rounded-xl bg-slate-50 p-4">
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-amber-500"
                    checked={notify}
                    onChange={(e) => setNotify(e.target.checked)}
                  />
                  <span className="text-sm">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Bell className="size-4" /> Notify people now
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5" /> {preview.audience.guests} registered guest
                        {preview.audience.guests === 1 ? '' : 's'}
                      </span>
                      <span>
                        · {preview.audience.staff} crew member{preview.audience.staff === 1 ? '' : 's'}
                      </span>
                      {Object.entries(preview.audience.accessibilityNeeds).map(([need, n]) => (
                        <Badge key={need} tone="blue">
                          {n} · {NEEDS[need as Need]}
                        </Badge>
                      ))}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Everyone gets a “Got it” link so you can see who has read it.
                    </span>
                  </span>
                </label>
              </section>
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="cue"
              busy={busy}
              disabled={preview.validationErrors.length > 0}
              onClick={() => void publish()}
            >
              {preview.firstPublish ? 'Publish page' : notify ? 'Publish & notify' : 'Publish silently'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
