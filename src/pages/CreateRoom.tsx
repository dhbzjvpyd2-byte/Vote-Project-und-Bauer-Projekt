import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import { useApp } from '../lib/AppContext';
import { emitAck } from '../lib/socket';
import { loadLastGameName, saveLastGameName, saveTeacherSession } from '../lib/storage';
import type { RoomMode } from '../types';

const MODES: { id: RoomMode; title: string; badge: string; text: string }[] = [
  {
    id: 'all',
    title: 'Alle müssen beitreten',
    badge: 'Erst warten, dann starten',
    text: 'Du wartest im Warteraum, bis alle Kinder da sind. Dann startest du das Spiel.',
  },
  {
    id: 'instant',
    title: 'Sofort starten',
    badge: 'Kinder können später dazukommen',
    text: 'Du kannst direkt loslegen. Kinder, die später kommen, spielen einfach mit.',
  },
];

export default function CreateRoom() {
  const navigate = useNavigate();
  const { name, openProfile, notify } = useApp();
  const [gameName, setGameName] = useState(() => loadLastGameName());
  const [mode, setMode] = useState<RoomMode>('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const game = gameName.trim() || 'Buzzer-Runde';
    setError('');
    setBusy(true);
    const result = await emitAck<{ code: string; token: string; presenterKey: string }>(
      'teacher:create',
      { teacherName: name, gameName: game, mode },
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Der Raum konnte nicht erstellt werden.');
      return;
    }
    saveLastGameName(game);
    saveTeacherSession({ code: result.code, token: result.token, presenterKey: result.presenterKey });
    notify(`Raum ${result.code} ist bereit! 🎉`);
    navigate(`/lehrer/${result.code}`);
  };

  return (
    <div className="page">
      <AppHeader backTo="/" backLabel="Startseite" />

      <main className="shell narrow">
        <div className="page-head">
          <span className="eyebrow">Für Lehrkräfte</span>
          <h1>Raum erstellen</h1>
          <p>Du bekommst einen Code und einen QR-Code. Deine Klasse kann sofort beitreten.</p>
        </div>

        <form className="panel form-panel" onSubmit={submit} noValidate>
          <div className="teacher-row">
            <Avatar name={name} size="lg" ring />
            <div>
              <span className="mini-label">Dein Name als Lehrkraft</span>
              <strong className="teacher-name">{name}</strong>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={openProfile}>
              Name ändern
            </button>
          </div>

          <label className="field">
            <span>Name des Spiels oder der Klasse</span>
            <input
              className="input input-lg"
              value={gameName}
              onChange={(event) => {
                setGameName(event.target.value);
                setError('');
              }}
              maxLength={40}
              placeholder="z. B. Klasse 5b"
              autoFocus
            />
            <span className="field-hint">
              Leer lassen – die Runde heißt dann „Buzzer-Runde“.
            </span>
          </label>

          <fieldset className="mode-group">
            <legend>Spielmodus</legend>
            <div className="mode-grid">
              {MODES.map((entry) => (
                <label
                  key={entry.id}
                  className={`mode-card${mode === entry.id ? ' is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={entry.id}
                    checked={mode === entry.id}
                    onChange={() => setMode(entry.id)}
                  />
                  <span className="mode-check" aria-hidden="true" />
                  <span className="mode-title">{entry.title}</span>
                  <span className="mode-badge">{entry.badge}</span>
                  <span className="mode-text">{entry.text}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {error ? (
            <p className="alert alert-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn btn-primary btn-xl btn-block" disabled={busy}>
            {busy ? 'Raum wird erstellt …' : 'Raum erstellen'}
          </button>
          <p className="field-hint center">
            Du kannst den Raum jederzeit wieder schließen.
          </p>
        </form>

        <aside className="panel tips">
          <h2>Gut zu wissen</h2>
          <ul>
            <li>Der Raumcode hat 6 Zeichen und ist leicht zu merken.</li>
            <li>Du kannst den Code vorzeigen oder den QR-Code scannen lassen.</li>
            <li>Du steuerst den Buzzer – die Kinder können nicht früher drücken.</li>
          </ul>
        </aside>
      </main>
    </div>
  );
}
