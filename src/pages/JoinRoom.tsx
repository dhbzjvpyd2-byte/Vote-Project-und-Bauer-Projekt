import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import CoinIcon from '../components/CoinIcon';
import { useApp } from '../lib/AppContext';
import { emitAck } from '../lib/socket';
import { loadPlayerToken, loadStudentSession, saveStudentSession } from '../lib/storage';

export default function JoinRoom() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { name, player, openProfile, notify } = useApp();

  const initialCode = (searchParams.get('code') ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (cleanCode.length !== 6) {
      setError('Der Raumcode hat 6 Zeichen. Schau noch einmal nach.');
      codeRef.current?.focus();
      return;
    }

    setError('');
    setBusy(true);
    const existing = loadStudentSession(cleanCode);
    const reuseToken =
      existing && existing.name.toLowerCase() === name.toLowerCase() ? existing.token : undefined;
    const result = await emitAck<{ studentId: string; token: string; name: string }>('student:join', {
      code: cleanCode,
      token: reuseToken,
      playerToken: loadPlayerToken(),
    });
    setBusy(false);

    if (!result.ok) {
      setError(result.error ?? 'Du konntest dem Raum nicht beitreten.');
      return;
    }

    saveStudentSession({
      code: cleanCode,
      token: result.token,
      studentId: result.studentId,
      name: result.name,
    });
    notify(`Du bist im Raum ${cleanCode}! 🎮`);
    navigate(`/schueler/${cleanCode}`);
  };

  return (
    <div className="page">
      <AppHeader backTo="/" backLabel="Startseite" />

      <main className="shell narrow">
        <div className="page-head">
          <span className="eyebrow">Für Kinder</span>
          <h1>Raum beitreten</h1>
          <p>Frag deine Lehrkraft nach dem Raumcode und tippe ihn hier ein.</p>
        </div>

        <form className="panel form-panel" onSubmit={submit} noValidate>
          {player ? (
            <div className="join-player">
              <Avatar
                name={name}
                emoji={player.avatarEmoji}
                frameClass={player.frameClass}
                size="lg"
                ring
              />
              <div>
                <span className="mini-label">Du spielst als</span>
                <strong>{name}</strong>
                <span className="join-player-stats">
                  <CoinIcon /> {player.coins} Coins · ⭐ {player.totalPoints} Punkte
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={openProfile}>
                Name ändern
              </button>
            </div>
          ) : null}
          {player ? (
            <p className="field-hint join-player-hint">
              Dein Profilname wird automatisch übernommen – du musst keinen neuen Namen eingeben.
            </p>
          ) : null}

          <label className="field">
            <span>Raumcode</span>
            <input
              ref={codeRef}
              className="input code-input"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                setError('');
              }}
              placeholder="ABC123"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              inputMode="text"
              maxLength={6}
              aria-describedby="code-hint"
            />
            <span className="field-hint" id="code-hint">
              6 Zeichen – Buchstaben und Zahlen.
            </span>
          </label>

          {error ? (
            <p className="alert alert-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn btn-primary btn-xl btn-block" disabled={busy}>
            {busy ? 'Du trittst bei …' : 'Beitreten'}
          </button>
        </form>
      </main>
    </div>
  );
}
