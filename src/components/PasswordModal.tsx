import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/AppContext';
import Avatar from './Avatar';

export default function PasswordModal() {
  const { player, setPassword } = useApp();
  const [value, setValue] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dismissKey = player ? `schulbuzzer.passwordPromptDismissed.${player.id}` : '';
  const [dismissed, setDismissed] = useState(() => {
    if (!player) return false;
    try {
      return window.sessionStorage.getItem(dismissKey) === '1';
    } catch {
      return false;
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!player) {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(window.sessionStorage.getItem(dismissKey) === '1');
    } catch {
      setDismissed(false);
    }
  }, [player?.id, dismissKey]);

  const dismiss = () => {
    setDismissed(true);
    if (!dismissKey) return;
    try {
      window.sessionStorage.setItem(dismissKey, '1');
    } catch {
      /* storage can be unavailable in private mode */
    }
  };

  const open = Boolean(player && !player.hasPassword && !dismissed);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open || !player) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (value.length < 4) {
      setError('Dein Passwort braucht mindestens 4 Zeichen.');
      inputRef.current?.focus();
      return;
    }
    if (value !== repeat) {
      setError('Die beiden Passwörter sind nicht gleich.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await setPassword(value);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Das Passwort konnte nicht gespeichert werden.');
      return;
    }
    setDismissed(true);
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <form
        className="modal profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-modal-title"
        onSubmit={submit}
      >
        <div className="modal-icon">
          <Avatar
            name={player.name}
            emoji={player.avatarEmoji}
            frameClass={player.frameClass}
            size="lg"
          />
        </div>
        <h2 id="password-modal-title">Passwort festlegen</h2>
        <p className="muted">
          Dein Profil ist noch ohne Passwort. Vergib jetzt eins, damit du dich später wieder
          anmelden kannst.
        </p>
        <label className="field">
          <span>Neues Passwort</span>
          <div className="password-wrap">
            <input
              ref={inputRef}
              className="input"
              type={show ? 'text' : 'password'}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError('');
              }}
              maxLength={64}
              autoComplete="new-password"
              disabled={busy}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShow((current) => !current)}
              aria-label={show ? 'Passwort verbergen' : 'Passwort anzeigen'}
            >
              {show ? 'Verbergen' : 'Anzeigen'}
            </button>
          </div>
        </label>
        <label className="field">
          <span>Passwort wiederholen</span>
          <input
            className="input"
            type={show ? 'text' : 'password'}
            value={repeat}
            onChange={(event) => {
              setRepeat(event.target.value);
              setError('');
            }}
            maxLength={64}
            autoComplete="new-password"
            disabled={busy}
          />
        </label>
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="field-hint">Mindestens 4 Zeichen.</p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={dismiss}
            disabled={busy}
          >
            Später
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Speichert …' : 'Passwort speichern'}
          </button>
        </div>
      </form>
    </div>
  );
}
