import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/AppContext';
import Avatar from './Avatar';
import CoinIcon from './CoinIcon';

export default function NameModal() {
  const { name, player, profileOpen, closeProfile, updateName } = useApp();
  const [value, setValue] = useState(name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!profileOpen) return;
    setValue(name);
    setError('');
    setBusy(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeProfile();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [profileOpen, name, closeProfile]);

  if (!profileOpen) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = value.trim();
    if (clean.length < 2) {
      setError('Dein Name braucht mindestens 2 Zeichen.');
      inputRef.current?.focus();
      return;
    }
    if (clean === name) {
      closeProfile();
      return;
    }
    setBusy(true);
    const result = await updateName(clean);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Dein Name konnte nicht gespeichert werden.');
      return;
    }
    closeProfile();
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={closeProfile}>
      <form
        className="modal profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="name-modal-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <div className="modal-icon">
          <Avatar
            name={value.trim() || '?'}
            emoji={player?.avatarEmoji}
            frameClass={player?.frameClass}
            size="lg"
          />
        </div>
        <h2 id="name-modal-title">Dein Profil</h2>
        <p className="muted">Ändere deinen Namen oder öffne dein ganzes Profil.</p>
        {player ? (
          <div className="modal-stats">
            <span>
              <CoinIcon /> <strong>{player.coins}</strong> Coins
            </span>
            <span>
              <strong>{player.totalPoints}</strong> Punkte
            </span>
            <span>
              <strong>{player.gamesPlayed}</strong> Spiele
            </span>
          </div>
        ) : null}
        <label className="field">
          <span>Dein Name</span>
          <input
            ref={inputRef}
            className="input input-xl"
            value={value}
            maxLength={24}
            placeholder="Gib deinen Namen ein ..."
            onChange={(event) => {
              setValue(event.target.value);
              setError('');
            }}
            disabled={busy}
          />
        </label>
        {error ? <p className="field-error">{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={closeProfile} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Speichert …' : 'Speichern ✓'}
          </button>
        </div>
        <Link className="text-btn modal-profile-link" to="/profil" onClick={closeProfile}>
          Ganzes Profil &amp; Shop öffnen →
        </Link>
      </form>
    </div>
  );
}
