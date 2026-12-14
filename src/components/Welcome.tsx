import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/AppContext';
import CoinIcon from './CoinIcon';
import Logo from './Logo';

type AuthMode = 'create' | 'login';

export default function Welcome() {
  const { createProfile, loginProfile, name } = useApp();
  const [mode, setMode] = useState<AuthMode>(() => (name.trim() ? 'login' : 'create'));
  const [value, setValue] = useState(name);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (name.trim()) passwordRef.current?.focus();
    else nameRef.current?.focus();
  }, []);

  const switchMode = (next: AuthMode) => {
    if (next === mode) return;
    setMode(next);
    setPassword('');
    setRepeat('');
    setShowPassword(false);
    setError('');
    window.setTimeout(() => {
      if (next === 'login') passwordRef.current?.focus();
      else nameRef.current?.focus();
    }, 0);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = value.trim().replace(/\s+/g, ' ');
    if (clean.length < 2) {
      setError('Dein Name braucht mindestens 2 Zeichen.');
      nameRef.current?.focus();
      return;
    }
    if (password.length < 4) {
      setError('Dein Passwort braucht mindestens 4 Zeichen.');
      passwordRef.current?.focus();
      return;
    }
    if (mode === 'create' && password !== repeat) {
      setError('Die beiden Passwörter sind nicht gleich.');
      passwordRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    const result =
      mode === 'create'
        ? await createProfile(clean, password)
        : await loginProfile(clean, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Das hat nicht geklappt. Bitte versuche es noch einmal.');
    }
  };

  const isCreate = mode === 'create';
  const ready = value.trim().length >= 2 && password.length >= 4;

  return (
    <main className="welcome">
      <div className="welcome-inner">
        <section className="welcome-copy">
          <Logo link={false} />
          <span className="eyebrow">Das Buzzer-Spiel für deine Klasse</span>
          <h1>
            👋 Willkommen bei <span className="text-gradient">SchulBuzzer!</span>
          </h1>
          <p className="welcome-sub">
            Spiele mit deiner Klasse! Tritt einem Raum bei, beantworte Fragen, sammle Speed-Punkte
            und verdiene Buzzer-Coins für dein Profil.
          </p>
          <ul className="welcome-points">
            <li>
              <span aria-hidden="true">⚡</span> In Echtzeit – alle buzzern gleichzeitig
            </li>
            <li>
              <CoinIcon /> Coins und Skins für dein eigenes Profil
            </li>
            <li>
              <span aria-hidden="true">🔑</span> Mit Namen und Passwort kommst du immer zurück
            </li>
          </ul>
        </section>

        <section className="welcome-card">
          <div className="welcome-mascot" aria-hidden="true">
            <span className="mascot-hand">👋</span>
            <span className="mascot-badge">?</span>
            <span className="mascot-coin">
              <CoinIcon />
            </span>
          </div>
          <h2>{isCreate ? 'Wie heißt du?' : 'Willkommen zurück!'}</h2>
          <p className="muted">
            {isCreate
              ? 'Wähle deinen Namen und ein Passwort.'
              : 'Melde dich mit deinem Namen und Passwort an.'}
          </p>

          <div className="auth-switch" role="tablist" aria-label="Profil">
            <button
              type="button"
              role="tab"
              aria-selected={isCreate}
              className={isCreate ? 'is-active' : ''}
              onClick={() => switchMode('create')}
            >
              Neu hier
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isCreate}
              className={!isCreate ? 'is-active' : ''}
              onClick={() => switchMode('login')}
            >
              Anmelden
            </button>
          </div>

          <form onSubmit={submit} noValidate>
            <label className="field">
              <span className="sr-only">Dein Name</span>
              <input
                ref={nameRef}
                className="input input-xl"
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setError('');
                }}
                placeholder="Dein Name"
                maxLength={24}
                autoComplete="username"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'welcome-error' : undefined}
                disabled={busy}
              />
            </label>
            <label className="field">
              <span className="sr-only">Dein Passwort</span>
              <div className="password-wrap">
                <input
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  className="input input-xl"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError('');
                  }}
                  placeholder="Passwort"
                  maxLength={64}
                  autoComplete={isCreate ? 'new-password' : 'current-password'}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'welcome-error' : undefined}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'}
                >
                  {showPassword ? 'Verbergen' : 'Anzeigen'}
                </button>
              </div>
            </label>
            {isCreate ? (
              <label className="field">
                <span className="sr-only">Passwort wiederholen</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="input input-xl"
                  value={repeat}
                  onChange={(event) => {
                    setRepeat(event.target.value);
                    setError('');
                  }}
                  placeholder="Passwort wiederholen"
                  maxLength={64}
                  autoComplete="new-password"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'welcome-error' : undefined}
                  disabled={busy}
                />
              </label>
            ) : null}
            {error ? (
              <p className="field-error" id="welcome-error" role="alert">
                {error}
              </p>
            ) : (
              <p className="field-hint">Mindestens 4 Zeichen. Merke dir dein Passwort gut.</p>
            )}
            <button
              type="submit"
              className="btn btn-primary btn-block btn-xl"
              disabled={busy || !ready}
            >
              {busy
                ? isCreate
                  ? 'Profil wird erstellt …'
                  : 'Du wirst angemeldet …'
                : isCreate
                  ? 'Profil erstellen'
                  : 'Anmelden'}
              {busy ? null : <span aria-hidden="true">→</span>}
            </button>
          </form>
          <p className="auth-note">
            {isCreate
              ? 'Deinen Namen kannst du nur einmal wählen.'
              : 'Noch kein Profil? Tippe auf „Neu hier“.'}
          </p>
        </section>
      </div>
    </main>
  );
}
