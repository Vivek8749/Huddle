/** The people who run the organization's events: invite, change roles, remove, leave. */
import { type OrganizerOrgView, type OrgMember } from '@huddle/contracts';
import { Copy, Link2, LogOut, Mail, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cx, ErrorNote, useToast } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { inviteLink, useCopy } from '../../../../lib/share';
import { useOrg } from '../context';
import '../../dashboard.css';
import '../org.css';
import './team.css';

export function TeamPage() {
  const { orgView, setOrgView } = useOrg();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const org = orgView.organization!;
  const isOwner = orgView.role === 'owner';
  const owners = orgView.members.filter((m) => m.role === 'owner').length;

  async function change(action: () => Promise<OrganizerOrgView>, done: string) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      toast(done, 'success');
      setOrgView(next);
      if (!next.organization) navigate('/app/welcome', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function remove(member: OrgMember) {
    const self = member.userId === orgView.userId;
    const question = self
      ? `Leave ${org.name}? You’ll lose access to its events, including ones you created. They stay with the team.`
      : `Remove ${member.email || 'this organizer'} from ${org.name}? Events they created stay with the team.`;
    if (window.confirm(question)) void change(() => api.removeMember(member.userId), self ? `You left ${org.name}` : 'Removed from the team');
  }

  function newCode() {
    if (window.confirm('Replace the join code? The current code and invite link stop working. People who already joined aren’t affected.')) {
      void change(api.newJoinCode, 'New join code ready');
    }
  }

  return (
    <div className="huddle-dashboard huddle-column">
      <header className="org-top">
        <p className="hd-eyebrow">{org.name.toUpperCase()}</p>
        <h1>Your team</h1>
        <p>Everyone here can create, edit and publish {org.name}’s events. Owners also run the portal and the team.</p>
      </header>

      <InviteTicket busy={busy} onNewCode={isOwner ? newCode : undefined} />
      {error && (
        <div className="tm-error">
          <ErrorNote error={error} />
        </div>
      )}

      <ul className="tm-people" aria-label="Organizers">
        {orgView.members.map((m) => {
          const self = m.userId === orgView.userId;
          const lastOwner = m.role === 'owner' && owners === 1;
          return (
            <li key={m.userId} className={cx('tm-person', m.role === 'owner' && 'is-owner')}>
              <span className="tm-face" aria-hidden>
                {(m.email || '?').slice(0, 1).toUpperCase()}
              </span>
              <div>
                <b>
                  {m.email || 'Organizer'} {self && <em>You</em>}
                </b>
                <small>
                  {m.role === 'owner' ? 'Owner' : 'Member'} · joined {new Date(m.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </small>
              </div>
              <div className="tm-actions">
                {isOwner && !lastOwner && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void change(() => api.setMemberRole(m.userId, m.role === 'owner' ? 'member' : 'owner'), m.role === 'owner' ? 'Now a member' : 'Now an owner')}
                  >
                    {m.role === 'owner' ? 'Make member' : 'Make owner'}
                  </button>
                )}
                {self && !lastOwner && (
                  <button type="button" disabled={busy} onClick={() => remove(m)}>
                    <LogOut aria-hidden /> Leave
                  </button>
                )}
                {isOwner && !self && (
                  <button type="button" className="is-danger" disabled={busy} onClick={() => remove(m)}>
                    Remove
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The join code as a pass to hand over, with a link that fills it in. */
export function InviteTicket({ busy, onNewCode }: { busy?: boolean; onNewCode?: () => void }) {
  const { orgView } = useOrg();
  const copy = useCopy();
  const org = orgView.organization!;
  const link = inviteLink(orgView);
  const mail = `mailto:?subject=${encodeURIComponent(`Join ${org.name} on Huddle`)}&body=${encodeURIComponent(`Help run ${org.name}’s events on Huddle:\n${link}\n\nOr sign in and enter the code ${org.joinCode}.`)}`;
  return (
    <section className="tm-invite" aria-labelledby="invite-title">
      <div>
        <h2 id="invite-title">Invite a teammate</h2>
        <p>Send the link. They make an account and land straight in {org.name}.</p>
        <div className="tm-send">
          <button type="button" className="is-main" onClick={() => void copy(link, 'Invite link')}>
            <Link2 aria-hidden /> Copy invite link
          </button>
          <a href={mail}>
            <Mail aria-hidden /> Email it
          </a>
        </div>
      </div>
      <div className="tm-code">
        <p>Or give them this code</p>
        <code>{org.joinCode}</code>
        <div>
          <button type="button" onClick={() => void copy(org.joinCode, 'Join code')}>
            <Copy aria-hidden /> Copy
          </button>
          {onNewCode && (
            <button type="button" disabled={busy} onClick={onNewCode}>
              <RefreshCw aria-hidden /> Replace
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
