import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Star } from 'lucide-react';
import { useNavigate } from 'react-router';
import { loadConfig } from '../lib/config';
import {
  type AuthMode,
  confirmEmail,
  login,
  register,
  requestedMode,
  requestedReturnTo,
  resendConfirmationCode,
  resetPassword,
  sendResetCode,
} from '../lib/auth';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/dm-sans/index.css';
import './sign-in.css';

/** account: email and password. confirm: code for a new account. forgot, reset: a new password. */
type Step = 'account' | 'confirm' | 'forgot' | 'reset';

const TITLES: Record<AuthMode | Exclude<Step, 'account'>, [string, string]> = {
  login: ['Welcome', 'back.'],
  register: ['Make your', 'entrance.'],
  confirm: ['Check your', 'email.'],
  forgot: ['Forgot it?', 'No worries.'],
  reset: ['Pick a new', 'password.'],
};

export function SignInPage() {
  const navigate = useNavigate();
  const returnTo = requestedReturnTo();
  const [mode, setMode] = useState<AuthMode>(requestedMode);
  const [step, setStep] = useState<Step>('account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  /** Accounts on this machine (development) have no emailed codes. Null until we know. */
  const [localAccounts, setLocalAccounts] = useState<boolean | null>(null);

  useEffect(() => {
    loadConfig()
      .then((config) => setLocalAccounts(config.authMode === 'dev'))
      .catch(() => setError('Sign-in is unavailable. Refresh and try again.'));
  }, []);

  const address = email.trim().toLowerCase();
  const newPassword = step === 'reset' || (step === 'account' && mode === 'register');

  function show(next: Step, nextMode = mode) {
    setStep(next);
    setMode(nextMode);
    setCode('');
    setError('');
    setNotice('');
  }

  function problem(): string {
    if ((step === 'account' || step === 'forgot') && !/^\S+@\S+\.\S+$/.test(address))
      return 'Enter a valid email address.';
    if ((step === 'confirm' || step === 'reset') && !/^\d{6}$/.test(code)) return 'Enter the 6-digit code from the email.';
    if (step === 'account' || step === 'reset') {
      if (password.length < 8 || password.length > 128) return 'Password must be 8 to 128 characters.';
      if (newPassword && !localAccounts && !(/[a-z]/.test(password) && /\d/.test(password)))
        return 'Add a lowercase letter and a number to your password.';
    }
    return '';
  }

  async function attempt(action: () => Promise<void>) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wrong = problem();
    if (wrong) return setError(wrong);
    void attempt(async () => {
      if (step === 'forgot') {
        await sendResetCode(address);
        setPassword('');
        return show('reset');
      }
      if (step === 'account') {
        const result = await (mode === 'register' ? register : login)(address, password);
        if (result === 'confirm') return show('confirm');
      } else if (step === 'confirm') await confirmEmail(address, code, password);
      else await resetPassword(address, code, password);
      navigate(returnTo, { replace: true });
    });
  }

  function resend() {
    void attempt(async () => {
      await (step === 'confirm' ? resendConfirmationCode : sendResetCode)(address);
      setCode('');
      setNotice('We sent a new code.');
    });
  }

  const [line, accent] = TITLES[step === 'account' ? mode : step];
  const subtitle: Record<Step, ReactNode> = {
    account:
      mode === 'login'
        ? 'Sign in to manage your events and invitations.'
        : 'Create your organizer account and bring everyone together.',
    confirm: (
      <>
        We sent a 6-digit code to <strong>{address}</strong>. Look in spam if it isn’t there in a minute.
      </>
    ),
    forgot: 'Tell us your email address and we’ll send a code to set a new password.',
    reset: (
      <>
        If <strong>{address}</strong> has an account, a 6-digit code is on its way.
      </>
    ),
  };
  const action: Record<Step, string> = {
    account: mode === 'login' ? 'Sign in' : 'Create account',
    confirm: 'Confirm and continue',
    forgot: 'Send the code',
    reset: 'Save and sign in',
  };

  return (
    <main className="huddle-auth">
      <div className="ha-backdrop" aria-hidden="true" />
      <img className="ha-ticket" src="/landing/ticket.webp" alt="" aria-hidden="true" />
      <img className="ha-disco" src="/landing/disco.webp" alt="" aria-hidden="true" />
      <a className="ha-back" href="/" aria-label="Back to Huddle home">
        <ArrowLeft /> <span>Back to home</span>
      </a>
      <section className="ha-card" aria-labelledby="ha-title">
        <a className="ha-brand" href="/" aria-label="Huddle home">
          <span className="ha-mark" aria-hidden="true">
            ✳
          </span>
          <span>Huddle</span>
        </a>
        <div className="ha-card-kicker">
          <Star fill="currentColor" aria-hidden="true" /> YOUR EVENT STARTS HERE
        </div>
        <h1 id="ha-title" className={step === 'account' ? undefined : 'ha-title-step'}>
          {line}
          <br />
          <em>{accent}</em>
        </h1>
        <p className="ha-subtitle">{subtitle[step]}</p>
        {step === 'account' && (
          <div className="ha-tabs" role="tablist" aria-label="Account action">
            {(['login', 'register'] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={mode === option}
                onClick={() => show('account', option)}
              >
                {option === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={submit} noValidate>
          {(step === 'account' || step === 'forgot') && (
            <>
              <label htmlFor="ha-email">Email address</label>
              <input
                id="ha-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </>
          )}
          {(step === 'confirm' || step === 'reset') && (
            <>
              <label htmlFor="ha-code">Code from the email</label>
              <input
                key={step}
                id="ha-code"
                className="ha-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                autoFocus
                required
              />
            </>
          )}
          {(step === 'account' || step === 'reset') && (
            <PasswordField
              label={step === 'reset' ? 'New password' : 'Password'}
              isNew={newPassword}
              hint={newPassword && !localAccounts ? '8+, with a letter and a number' : '8 characters or more'}
              value={password}
              onChange={setPassword}
            />
          )}
          {error && (
            <p className="ha-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="ha-notice" role="status">
              {notice}
            </p>
          )}
          <button className="ha-submit" type="submit" disabled={busy || localAccounts === null}>
            {busy ? (
              <>
                <span className="ha-spinner" /> One moment…
              </>
            ) : (
              <>
                {action[step]} <ArrowRight aria-hidden="true" />
              </>
            )}
          </button>
        </form>
        <div className="ha-links">
          {step === 'account' && mode === 'login' && localAccounts === false && (
            <button type="button" onClick={() => show('forgot')}>
              Forgot your password?
            </button>
          )}
          {(step === 'confirm' || step === 'reset') && (
            <button type="button" onClick={resend} disabled={busy}>
              Send a new code
            </button>
          )}
          {step !== 'account' && (
            <button type="button" onClick={() => show('account', step === 'confirm' ? mode : 'login')}>
              {step === 'confirm' ? 'Use another email' : 'Back to sign in'}
            </button>
          )}
        </div>
        <p className="ha-privacy">
          <LockKeyhole aria-hidden="true" /> Your account keeps your event studio private.
        </p>
      </section>
      <p className="ha-footnote">ONE LINK. EVERYONE IN THE LOOP.</p>
    </main>
  );
}

function PasswordField(props: {
  label: string;
  hint: string;
  isNew: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor="ha-password">{props.label}</label>
      <div className="ha-password-wrap">
        <input
          id="ha-password"
          type={visible ? 'text' : 'password'}
          autoComplete={props.isNew ? 'new-password' : 'current-password'}
          placeholder={props.hint}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          minLength={8}
          maxLength={128}
          required
        />
        <button
          type="button"
          className="ha-eye"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </>
  );
}
