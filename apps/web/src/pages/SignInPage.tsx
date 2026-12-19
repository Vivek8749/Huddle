import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Star } from 'lucide-react';
import { useNavigate } from 'react-router';
import { loadConfig } from '../lib/config';
import { type AuthMode, login, register, requestedMode, requestedReturnTo, signIn } from '../lib/auth';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/dm-sans/index.css';
import './sign-in.css';

export function SignInPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>(requestedMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devMode, setDevMode] = useState(false);
  const [configReady, setConfigReady] = useState(false);
  const returnTo = requestedReturnTo();

  useEffect(() => {
    loadConfig()
      .then((config) => setDevMode(config.authMode === 'dev'))
      .catch(() => setError('Sign-in is unavailable. Refresh and try again.'))
      .finally(() => setConfigReady(true));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!devMode) return await signIn(returnTo, mode);
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (password.length < 8 || password.length > 128) return setError('Password must be 8 to 128 characters.');
    setBusy(true);
    try {
      if (mode === 'register') await register(email.trim(), password);
      else await login(email.trim(), password);
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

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
        <h1 id="ha-title">
          {mode === 'login' ? (
            <>
              Welcome
              <br />
              <em>back.</em>
            </>
          ) : (
            <>
              Make your
              <br />
              <em>entrance.</em>
            </>
          )}
        </h1>
        <p className="ha-subtitle">
          {devMode
            ? mode === 'login'
              ? 'Sign in to manage your events and invitations.'
              : 'Create your organizer account and bring everyone together.'
            : 'Sign in securely to manage your events and invitations.'}
        </p>
        {devMode && (
          <div className="ha-tabs" role="tablist" aria-label="Account action">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create account
            </button>
          </div>
        )}
        {devMode ? (
          <form onSubmit={submit} noValidate>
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
            <label htmlFor="ha-password">Password</label>
            <div className="ha-password-wrap">
              <input
                id="ha-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="8 characters or more"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                maxLength={128}
                required
              />
              <button
                type="button"
                className="ha-eye"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
            {error && (
              <p className="ha-error" role="alert">
                {error}
              </p>
            )}
            <button className="ha-submit" type="submit" disabled={busy}>
              {busy ? (
                <>
                  <span className="ha-spinner" /> One moment…
                </>
              ) : (
                <>
                  {devMode ? (mode === 'login' ? 'Sign in' : 'Create account') : 'Continue securely'}{' '}
                  <ArrowRight aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        ) : (
          <button
            className="ha-submit"
            type="button"
            disabled={!configReady || busy}
            onClick={() => {
              setBusy(true);
              void signIn(returnTo, mode);
            }}
          >
            {!configReady ? (
              'Loading sign-in…'
            ) : (
              <>
                Continue with Huddle <ArrowRight aria-hidden="true" />
              </>
            )}
          </button>
        )}
        <p className="ha-privacy">
          <LockKeyhole aria-hidden="true" /> Your account keeps your event studio private.
        </p>
      </section>
      <p className="ha-footnote">ONE LINK. EVERYONE IN THE LOOP.</p>
    </main>
  );
}
