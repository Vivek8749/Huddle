/** The admission ticket guests fill in: printed event details and a tear-off stub, like the one on the invitation. */
import { type EventDetails, formatRange } from '@huddle/contracts';
import type { FormHTMLAttributes, ReactNode } from 'react';
import '@fontsource/anton/latin-400.css';
import './register-ticket.css';

const month = (value: string) => new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));

interface Props {
  details: EventDetails;
  /** Small print above the title, such as "40 places left". */
  topLine?: string;
  stub: ReactNode;
  children: ReactNode;
  /** Makes the ticket a form. */
  onSubmit?: FormHTMLAttributes<HTMLFormElement>['onSubmit'];
}

export function TicketShell({ details, topLine, stub, children, onSubmit }: Props) {
  const venue = details.locations[0]?.name;
  const ticket = (
    <>
      <div className="tk-main">
        <header className="tk-print">
          <p className="tk-date" aria-hidden>
            {month(details.startsAt)}
            <b>{Number(details.startsAt.slice(8, 10))}</b>
          </p>
          <div>
            <p className="tk-small">{topLine ?? 'Admission ticket'}</p>
            <h2 id="register-heading">{details.title}</h2>
            <p className="tk-when">
              {formatRange(details.startsAt, details.endsAt)}
              {venue && ` · ${venue}`}
            </p>
          </div>
        </header>
        {children}
      </div>
      <div className="tk-stub">{stub}</div>
    </>
  );
  return (
    <section id="register" className="tk-wrap" aria-labelledby="register-heading">
      {onSubmit ? (
        <form className="tk" onSubmit={onSubmit}>
          {ticket}
        </form>
      ) : (
        <div className="tk">{ticket}</div>
      )}
    </section>
  );
}

export function Barcode() {
  return <span className="tk-bars" aria-hidden />;
}
