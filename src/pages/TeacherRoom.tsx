import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import Confetti from '../components/Confetti';
import ConfirmDialog from '../components/ConfirmDialog';
import GameResults from '../components/GameResults';
import Logo from '../components/Logo';
import QrCode from '../components/QrCode';
import Ranking from '../components/Ranking';
import { useApp } from '../lib/AppContext';
import { formatMs, joinUrl, studentCount } from '../lib/format';
import { emitAck, socket } from '../lib/socket';
import {
  clearTeacherSession,
  loadTeacherSession,
  saveTeacherSession,
} from '../lib/storage';
import type { RoomState } from '../types';

type ConfirmState =
  | { kind: 'end' }
  | { kind: 'delete' }
  | { kind: 'kick'; id: string; name: string }
  | null;

const STATE_LABEL: Record<string, string> = {
  idle: 'Buzzer gesperrt',
  locked: 'Buzzer gesperrt',
  armed: 'Buzzer frei',
  winner: 'Buzzer frei · Speed',
  scored: 'Richtig beantwortet',
  wrong: 'Leider falsch',
  ended: 'Beendet',
};

export default function TeacherRoom() {
  const { code = '' } = useParams<{ code: string }>();
  const roomCode = code.toUpperCase();
  const navigate = useNavigate();
  const { online, openProfile, notify } = useApp();

  const [session] = useState(() => loadTeacherSession(roomCode));
  const [presenterKey, setPresenterKey] = useState<string | null>(session?.presenterKey ?? null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [status, setStatus] = useState<'connecting' | 'ready' | 'error'>(
    session ? 'connecting' : 'error',
  );
  const [error, setError] = useState(
    session ? '' : 'Diesen Raum hast du nicht erstellt. Erstelle einen neuen Raum.',
  );
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [confetti, setConfetti] = useState(false);
  const prevWinner = useRef<string | null>(null);
  const confettiTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!session) return undefined;
    if (!online) return undefined;

    let active = true;
    const join = async () => {
      const result = await emitAck<{ room: RoomState; presenterKey?: string }>('teacher:join', {
        code: roomCode,
        token: session.token,
      });
      if (!active) return;
      if (result.ok) {
        setRoom(result.room);
        setStatus('ready');
        if (result.presenterKey) {
          setPresenterKey(result.presenterKey);
          saveTeacherSession({
            code: roomCode,
            token: session.token,
            presenterKey: result.presenterKey,
          });
        }
      } else {
        setError(result.error ?? 'Der Raum konnte nicht geöffnet werden.');
        setStatus('error');
      }
    };
    void join();

    const onUpdate = (state: RoomState) => {
      if (state.code === roomCode) {
        setRoom(state);
        setStatus('ready');
      }
    };
    const onClosed = () => {
      setRoom(null);
      setStatus('error');
      setError('Dieser Raum wurde beendet.');
    };

    socket.on('room:update', onUpdate);
    socket.on('room:closed', onClosed);
    return () => {
      active = false;
      socket.off('room:update', onUpdate);
      socket.off('room:closed', onClosed);
    };
  }, [roomCode, online, session]);

  useEffect(() => {
    setQuestion(room?.question ?? '');
  }, [room?.question, room?.questionNumber]);

  useEffect(() => {
    if (!room) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [room?.status, room?.round.id, room?.questionNumber]);

  useEffect(() => {
    const winner = room?.round.winnerId ?? null;
    if (winner && winner !== prevWinner.current) {
      prevWinner.current = winner;
      setConfetti(true);
      if (confettiTimer.current) window.clearTimeout(confettiTimer.current);
      confettiTimer.current = window.setTimeout(() => setConfetti(false), 5200);
    }
    if (!winner) prevWinner.current = null;
  }, [room?.round.winnerId]);

  useEffect(() => {
    if (room?.status === 'ended') setConfetti(false);
  }, [room?.status]);

  useEffect(
    () => () => {
      if (confettiTimer.current) window.clearTimeout(confettiTimer.current);
    },
    [],
  );

  const run = async (
    key: string,
    event: string,
    payload: Record<string, unknown> = {},
  ): Promise<boolean> => {
    setBusy(key);
    const result = await emitAck(event, { code: roomCode, ...payload });
    setBusy(null);
    if (!result.ok) {
      notify(result.error ?? 'Das hat nicht geklappt.');
      return false;
    }
    return true;
  };

  const publishQuestion = () => {
    if (question.trim().length < 3) {
      notify('Schreibe zuerst eine Frage auf.');
      return;
    }
    void run('publish', 'teacher:publish', { question: question.trim() });
  };

  const armBuzzer = () => void run('arm', 'teacher:arm');

  const mark = (correct: boolean) => void run('mark', 'teacher:mark', { correct });
  const nextRound = () => void run('next', 'teacher:next');
  const lockBuzzer = () => void run('lock', 'teacher:lock');
  const startGame = () => void run('start', 'teacher:start');
  const togglePause = () => {
    if (!room) return;
    void run('pause', 'teacher:pause', { paused: !room.paused });
  };
  const restart = () => void run('restart', 'teacher:restart');

  const adjustPoints = async (studentId: string, delta: number) => {
    const result = await emitAck('teacher:award', { code: roomCode, studentId, delta });
    if (!result.ok) notify(result.error ?? 'Punkte konnten nicht geändert werden.');
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} kopiert!`);
    } catch {
      notify('Kopieren hat nicht geklappt. Markiere den Text bitte selbst.');
    }
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    if (confirm.kind === 'end') {
      if (await run('end', 'teacher:end')) setConfirm(null);
    } else if (confirm.kind === 'delete') {
      const ok = await run('delete', 'teacher:delete');
      clearTeacherSession(roomCode);
      if (ok) navigate('/');
    } else if (confirm.kind === 'kick') {
      await run(`kick:${confirm.id}`, 'teacher:kick', { studentId: confirm.id });
      setConfirm(null);
    }
  };

  const presentHref = presenterKey
    ? `/lehrer/${roomCode}/praesentation?key=${encodeURIComponent(presenterKey)}`
    : null;

  const roundState = room?.round.state ?? 'idle';
  const winnerVisible =
    roundState === 'winner' || roundState === 'scored' || roundState === 'wrong';

  return (
    <div className="page">
      <header className="roombar">
        <div className="roombar-left">
          <Logo />
          {room ? <span className="chip chip-code">Raum {room.code}</span> : null}
          <span className="chip chip-role">Lehrkraft</span>
        </div>
        <div className="roombar-actions">
          <button type="button" className="icon-btn" onClick={openProfile} title="Namen ändern">
            ✏️
          </button>
          {presentHref && room ? (
            <a
              className="btn btn-ghost btn-sm"
              href={presentHref}
              target="_blank"
              rel="noreferrer"
              aria-label="Präsentation in neuem Tab öffnen"
            >
              🖥️ <span className="btn-label">Präsentation</span>
            </a>
          ) : null}
          {room?.status === 'playing' ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${room.paused ? 'btn-primary' : 'btn-ghost'}`}
                onClick={togglePause}
                disabled={busy !== null}
              >
                {room.paused ? '▶️ Weiter' : '⏸️ Pause'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirm({ kind: 'end' })}
              >
                🏁 Beenden
              </button>
            </>
          ) : null}
        </div>
      </header>

      {status === 'connecting' && !room ? (
        <main className="shell center-screen">
          <div className="panel loading-card">
            <span className="spinner" aria-hidden="true" />
            <h1>Raum wird geöffnet …</h1>
            <p className="muted">Einen kleinen Moment bitte.</p>
          </div>
        </main>
      ) : null}

      {status === 'error' ? (
        <main className="shell center-screen">
          <div className="panel error-card">
            <span className="error-emoji" aria-hidden="true">
              🙈
            </span>
            <h1>Raum nicht geöffnet</h1>
            <p>{error}</p>
            <div className="button-row">
              <Link className="btn btn-primary" to="/">
                Zur Startseite
              </Link>
              <Link className="btn btn-ghost" to={roomCode ? `/beitreten?code=${roomCode}` : '/beitreten'}>
                Als Kind beitreten
              </Link>
            </div>
          </div>
        </main>
      ) : null}

      {room && status === 'ready' && room.status === 'lobby' ? (
        <main className="shell lobby">
          <section className="ready-panel">
            <div className="ready-main">
              <span className="eyebrow">Dein Raum ist bereit!</span>
              <h1>Lass deine Klasse beitreten</h1>
              <p className="ready-game">{room.gameName}</p>
              <div className="code-display" aria-label={`Raumcode ${room.code}`}>
                {room.code}
              </div>
              <div className="code-actions">
                <button type="button" className="btn btn-primary" onClick={() => copy(room.code, 'Raumcode')}>
                  📋 Code kopieren
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => copy(joinUrl(room.code), 'Beitritts-Link')}
                >
                  🔗 Link kopieren
                </button>
              </div>
              <p className="ready-hint">
                Öffne <strong>SchulBuzzer</strong> auf den Geräten der Kinder und tippe den Code ein –
                oder lasse den QR-Code scannen.
              </p>
            </div>
            <div className="ready-qr">
              <QrCode value={joinUrl(room.code)} />
              <span className="qr-caption">Scannen &amp; mitspielen</span>
            </div>
          </section>

          <div className="lobby-grid">
            <section className="panel participants-panel">
              <div className="panel-head">
                <div>
                  <h2>Wer ist da?</h2>
                  <p className="muted small">
                    {studentCount(room.students.length)} ·{' '}
                    {room.students.filter((student) => student.online).length} verbunden
                  </p>
                </div>
                <span className="count-chip">{room.students.length}</span>
              </div>

              {room.students.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-emoji" aria-hidden="true">
                    🪑
                  </span>
                  <h3>Noch ist niemand da</h3>
                  <p>Zeige den Code oder den QR-Code. Die Kinder erscheinen hier automatisch.</p>
                </div>
              ) : (
                <ul className="student-grid">
                  {room.students.map((student) => (
                    <li
                      key={student.id}
                      className={`student-card${student.online ? '' : ' is-offline'}`}
                    >
                      <Avatar
                        name={student.name}
                        emoji={student.avatarEmoji}
                        frameClass={student.frameClass}
                        size="md"
                        online={student.online}
                      />
                      <span className="student-name">{student.name}</span>
                      <span className={`ready-chip${student.online ? ' ok' : ''}`}>
                        {student.online ? '✓ bereit' : 'nicht verbunden'}
                      </span>
                      <button
                        type="button"
                        className="kick-btn"
                        onClick={() =>
                          setConfirm({ kind: 'kick', id: student.id, name: student.name })
                        }
                        aria-label={`${student.name} aus dem Raum entfernen`}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <aside className="panel start-panel">
              <span className="mini-label">Dein Spiel</span>
              <h2>{room.gameName}</h2>
              <p className="muted">Lehrkraft: {room.teacherName}</p>

              <div className="start-meta">
                <div>
                  <span>{room.students.length}</span>
                  <small>Kinder</small>
                </div>
                <div>
                  <span>{room.students.filter((student) => student.online).length}</span>
                  <small>verbunden</small>
                </div>
              </div>

              <p className="mode-note">
                {room.mode === 'all'
                  ? 'Modus „Alle müssen beitreten“: Du startest, wenn alle da sind.'
                  : 'Modus „Sofort starten“: Kinder können auch später noch dazukommen.'}
              </p>

              <button
                type="button"
                className="btn btn-primary btn-xl btn-block"
                onClick={startGame}
                disabled={busy === 'start' || (room.mode === 'all' && room.students.length === 0)}
              >
                {busy === 'start' ? 'Startet …' : 'Spiel starten →'}
              </button>
              {room.students.length === 0 && room.mode === 'all' ? (
                <p className="field-hint center">Mindestens ein Kind muss beigetreten sein.</p>
              ) : room.students.length === 0 ? (
                <p className="field-hint center">
                  Du kannst jetzt starten. Kinder können später dazukommen.
                </p>
              ) : (
                <p className="field-hint center">Der Buzzer ist bis zum Start gesperrt.</p>
              )}

              <button
                type="button"
                className="text-btn danger"
                onClick={() => setConfirm({ kind: 'delete' })}
              >
                Raum schließen
              </button>
            </aside>
          </div>
        </main>
      ) : null}

      {room && status === 'ready' && room.status === 'playing' ? (
        <main className="shell teacher-game">
          <div className="game-grid">
            <section className="game-main">
              <section className="panel question-panel">
                <div className="panel-head">
                  <div className="head-tags">
                    <span className="round-chip">Frage {room.questionNumber}</span>
                    <span className={`state-chip state-${room.paused ? 'paused' : roundState}`}>
                      {room.paused ? 'Pausiert' : STATE_LABEL[roundState] ?? 'Bereit'}
                    </span>
                  </div>
                  <span className="muted small">
                    {studentCount(room.students.filter((student) => student.online).length)} online
                  </span>
                </div>

                {roundState === 'idle' ? (
                  <div className="ask-block">
                    <label className="field">
                      <span>Deine Frage</span>
                      <textarea
                        className="input textarea"
                        rows={3}
                        value={question}
                        maxLength={220}
                        placeholder="z. B. Wie heißt die Hauptstadt von Frankreich?"
                        onChange={(event) => setQuestion(event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-xl btn-block"
                      onClick={publishQuestion}
                      disabled={busy !== null || question.trim().length < 3}
                    >
                      👀 FRAGE ANZEIGEN
                    </button>
                    <p className="field-hint center">
                      Zuerst zeigen, dann freigeben: Die Klasse liest die Frage, der Buzzer bleibt gesperrt.
                    </p>
                  </div>
                ) : roundState === 'locked' ? (
                  <div className="question-live">
                    <p className="question-text">{room.question}</p>
                    <p className={`live-note${room.paused ? ' is-locked' : ''}`}>
                      <span aria-hidden="true">{room.paused ? '⏸️' : '🔒'}</span>
                      {room.paused
                        ? 'Das Spiel ist pausiert.'
                        : 'Buzzer gesperrt – die Klasse kann die Frage schon lesen.'}
                    </p>
                    <button
                      type="button"
                      className="btn btn-arm btn-xl btn-block"
                      onClick={armBuzzer}
                      disabled={room.paused || busy !== null}
                    >
                      {room.paused ? '⏸️ Pausiert' : '🚀 BUZZER FREIGEBEN'}
                    </button>
                    <p className="field-hint center">
                      Solange du nicht klickst, können die Kinder nicht buzzern.
                    </p>
                    <div className="center">
                      <button
                        type="button"
                        className="text-btn"
                        onClick={nextRound}
                        disabled={busy !== null}
                      >
                        Frage überspringen → nächste Runde
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="question-live">
                    <p className="question-text">{room.question}</p>

                    {roundState === 'armed' ? (
                      <div className="arm-row">
                        <p className={`live-note${room.paused ? ' is-locked' : ''}`}>
                          <span className="live-dot" aria-hidden="true" />
                          {room.paused
                            ? 'Das Spiel ist pausiert.'
                            : 'Buzzer ist frei! Jetzt können alle Kinder drücken.'}
                        </p>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={lockBuzzer}
                            disabled={busy !== null || room.paused}
                          >
                            🔒 Buzzer sperren
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={nextRound}
                            disabled={busy !== null || room.paused}
                          >
                            Nächste Frage →
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {winnerVisible ? (
                      <div
                        className={`winner-card${
                          roundState === 'scored'
                            ? ' is-correct'
                            : roundState === 'wrong'
                              ? ' is-wrong'
                              : ''
                        }`}
                        role="status"
                        aria-live="polite"
                      >
                        <span className="winner-kicker">🏆 SCHNELLSTER BUZZER!</span>
                        <p className="winner-name">
                          🎉 {room.round.winnerName} hat als erster gebuzzert!
                        </p>
                        {roundState === 'winner' ? (
                          <p className="ask-student">
                            {room.round.winnerName}, was ist deine Antwort?
                          </p>
                        ) : null}
                        {room.round.winnerMs !== null ? (
                          <span className="winner-time">⚡ {formatMs(room.round.winnerMs)}</span>
                        ) : null}

                        {roundState === 'winner' ? (
                          <div className="winner-actions">
                            <button
                              type="button"
                              className="btn btn-correct btn-lg"
                              onClick={() => mark(true)}
                              disabled={busy !== null}
                            >
                              ✅ Richtig! (+50 Punkte)
                            </button>
                            <button
                              type="button"
                              className="btn btn-wrong btn-lg"
                              onClick={() => mark(false)}
                              disabled={busy !== null}
                            >
                              ❌ Falsch
                            </button>
                          </div>
                        ) : null}

                        {roundState === 'scored' ? (
                          <div className="winner-actions">
                            <p className="result-note">
                              ✅ Richtig! {room.round.winnerName} bekommt 50 Punkte.
                            </p>
                            <button
                              type="button"
                              className="btn btn-primary btn-lg"
                              onClick={nextRound}
                              disabled={busy !== null}
                            >
                              Nächste Frage →
                            </button>
                          </div>
                        ) : null}

                        {roundState === 'wrong' ? (
                          <div className="winner-actions column">
                            <p className="result-note">❌ Leider falsch. Wer probiert es noch?</p>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-primary"
                                onClick={armBuzzer}
                                disabled={busy !== null || room.paused}
                              >
                                🔁 Buzzer wieder freigeben
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost"
                                onClick={nextRound}
                                disabled={busy !== null}
                              >
                                Nächste Frage →
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {winnerVisible && room.round.buzzes.length > 0 ? (
                      <div className="speed-board">
                        <div className="speed-board-head">
                          <div>
                            <span className="mini-label">Gemessen ab der Freigabe</span>
                            <h3>⚡ Speed-Punkte dieser Runde</h3>
                          </div>
                          {roundState === 'winner' && room.round.speedOpen ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={lockBuzzer}
                              disabled={busy !== null}
                            >
                              Weitere Buzzes stoppen
                            </button>
                          ) : null}
                        </div>
                        <ol className="speed-list teacher-speed-list">
                          {[...room.round.buzzes]
                            .sort((a, b) => a.ms - b.ms || a.rank - b.rank)
                            .map((buzz) => (
                              <li key={`${buzz.studentId}-${buzz.ms}`}>
                                <span className="speed-rank">
                                  {buzz.rank === 1 ? '🥇' : buzz.rank === 2 ? '🥈' : buzz.rank === 3 ? '🥉' : buzz.rank}
                                </span>
                                <Avatar
                                  name={buzz.name}
                                  emoji={buzz.avatarEmoji}
                                  size="sm"
                                />
                                <span className="speed-name">{buzz.name}</span>
                                <span className="speed-time">⚡ {formatMs(buzz.ms)}</span>
                                <strong className="speed-points">+{buzz.points}</strong>
                              </li>
                            ))}
                        </ol>
                        {roundState === 'winner' && room.round.speedOpen ? (
                          <p className="field-hint">
                            Weitere Kinder können noch buzzern, bis du „Richtig“ oder „Falsch“
                            wählst.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )}
              </section>

              {room.history.length > 0 ? (
                <section className="panel history-panel">
                  <div className="panel-head">
                    <h2>Letzte Runden</h2>
                  </div>
                  <ul className="history-list">
                    {[...room.history]
                      .reverse()
                      .slice(0, 4)
                      .map((entry, index) => (
                        <li key={`${entry.at}-${index}`}>
                          <span
                            className={`history-dot${entry.correct ? ' ok' : ' bad'}`}
                            aria-hidden="true"
                          />
                          <span className="history-q">{entry.question}</span>
                          <span className="history-winner">
                            {entry.winnerName ?? '–'} · {entry.correct ? 'richtig' : 'falsch'}
                          </span>
                        </li>
                      ))}
                  </ul>
                </section>
              ) : null}
            </section>

            <aside className="game-side">
              <section className="panel">
                <div className="panel-head">
                  <h2>🏆 Rangliste</h2>
                  <span className="muted small">Punkte ändern: − / +</span>
                </div>
                <Ranking
                  students={room.students}
                  editable
                  onAdjust={(studentId, delta) => void adjustPoints(studentId, delta)}
                  emptyText="Noch keine Kinder im Raum."
                />
              </section>

              <section className="panel speed-rules-panel">
                <div className="panel-head">
                  <h2>⚡ Speed &amp; Coins</h2>
                </div>
                <div className="speed-rule-grid compact">
                  <span>🥇 1. <strong>100</strong></span>
                  <span>🥈 2. <strong>80</strong></span>
                  <span>🥉 3. <strong>60</strong></span>
                  <span>4. <strong>40</strong></span>
                  <span>5. <strong>20</strong></span>
                  <span>Andere <strong>10</strong></span>
                </div>
                <p className="field-hint">
                  Jede Runde: Richtig +50 Punkte. Pro Spiel: 20 Coins für den schnellsten und 10
                  Coins für den zweitschnellsten Buzzer. Teilnahme: 20 Coins, erste richtige Antwort:
                  30 Coins.
                </p>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h2>Mitspieler</h2>
                  <span className="count-chip">
                    {room.students.filter((student) => student.online).length}/{room.students.length}
                  </span>
                </div>
                <ul className="people-list">
                  {room.students.map((student) => (
                    <li key={student.id}>
                      <Avatar
                        name={student.name}
                        emoji={student.avatarEmoji}
                        frameClass={student.frameClass}
                        size="sm"
                        online={student.online}
                      />
                      <span className="people-name">{student.name}</span>
                      <button
                        type="button"
                        className="kick-btn small"
                        onClick={() =>
                          setConfirm({ kind: 'kick', id: student.id, name: student.name })
                        }
                        aria-label={`${student.name} entfernen`}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </main>
      ) : null}

      {room && status === 'ready' && room.status === 'ended' ? (
        <main className="shell results-main">
          {room.results ? (
            <GameResults
              results={room.results}
              gameName={room.gameName}
              role="teacher"
              onRestart={restart}
              onDelete={() => setConfirm({ kind: 'delete' })}
              readyCount={room.students.filter((student) => student.ready).length}
              busy={busy !== null}
            />
          ) : (
            <div className="panel loading-card">
              <h1>Ergebnisse werden geladen …</h1>
              <p className="muted">Einen kleinen Moment bitte.</p>
            </div>
          )}
        </main>
      ) : null}

      {confetti && room?.status !== 'ended' ? <Confetti /> : null}

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm?.kind === 'end'
            ? 'Spiel beenden?'
            : confirm?.kind === 'delete'
              ? 'Raum löschen?'
              : confirm
                ? `${confirm.name} entfernen?`
                : ''
        }
        text={
          confirm?.kind === 'end'
            ? 'Die Ergebnisse werden gespeichert. Danach sehen alle die Rangliste mit Punkten, richtigen Antworten und Coins.'
            : confirm?.kind === 'delete'
              ? 'Der Raum wird sofort geschlossen. Die Profile der Kinder und die Ergebnisse bleiben erhalten.'
              : confirm
                ? `${confirm.name} kann nicht mehr mitbuzzern. Der Name verschwindet aus der Liste.`
                : ''
        }
        confirmLabel={
          confirm?.kind === 'end' ? 'Spiel beenden' : confirm?.kind === 'delete' ? 'Ja, löschen' : 'Entfernen'
        }
        danger={confirm?.kind === 'delete' || confirm?.kind === 'kick'}
        busy={busy === 'end' || busy === 'delete' || (busy ?? '').startsWith('kick')}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void handleConfirm()}
      />
    </div>
  );
}
