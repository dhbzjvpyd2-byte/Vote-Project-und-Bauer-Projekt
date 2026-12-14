import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import CoinIcon from '../components/CoinIcon';
import Confetti from '../components/Confetti';
import ConfirmDialog from '../components/ConfirmDialog';
import GameResults from '../components/GameResults';
import Logo from '../components/Logo';
import { useApp } from '../lib/AppContext';
import { formatMs, studentCount } from '../lib/format';
import { emitAck, socket } from '../lib/socket';
import {
  clearStudentSession,
  loadPlayerToken,
  loadStudentSession,
  saveStudentSession,
  type StudentSession,
} from '../lib/storage';
import type { RoomState } from '../types';

export default function StudentRoom() {
  const { code = '' } = useParams<{ code: string }>();
  const roomCode = code.toUpperCase();
  const navigate = useNavigate();
  const { online, notify, player, refreshPlayer } = useApp();

  const [session, setSession] = useState<StudentSession | null>(() =>
    loadStudentSession(roomCode),
  );
  const [room, setRoom] = useState<RoomState | null>(null);
  const [status, setStatus] = useState<'connecting' | 'ready' | 'error' | 'removed'>(
    session ? 'connecting' : 'error',
  );
  const [message, setMessage] = useState(
    session ? '' : 'Du bist noch nicht in diesem Raum. Gib zuerst den Code ein.',
  );
  const [submitted, setSubmitted] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [burst, setBurst] = useState(false);
  const [readyBusy, setReadyBusy] = useState(false);
  const removedRef = useRef(false);
  const burstTimer = useRef<number | null>(null);
  const refreshedResults = useRef(false);

  useEffect(() => {
    if (!session) {
      navigate(`/beitreten?code=${roomCode}`, { replace: true });
    }
  }, [session, navigate, roomCode]);

  useEffect(() => {
    if (!session || !online || removedRef.current) return undefined;

    let active = true;
    const join = async () => {
      const result = await emitAck<{
        studentId: string;
        token: string;
        name: string;
        room: RoomState;
      }>('student:join', {
        code: roomCode,
        token: session.token,
        playerToken: loadPlayerToken(),
      });
      if (!active) return;
      if (result.ok) {
        setRoom(result.room);
        setStatus('ready');
        setMessage('');
        if (result.token !== session.token || result.studentId !== session.studentId) {
          const nextSession = {
            code: roomCode,
            token: result.token,
            studentId: result.studentId,
            name: result.name,
          };
          setSession(nextSession);
          saveStudentSession(nextSession);
        }
      } else {
        setStatus('error');
        setMessage(result.error ?? 'Du konntest dem Raum nicht beitreten.');
      }
    };
    void join();

    const onUpdate = (state: RoomState) => {
      if (state.code !== roomCode) return;
      setRoom(state);
      setStatus('ready');
    };
    const onClosed = () => {
      removedRef.current = true;
      setRoom(null);
      setStatus('removed');
      setMessage('Die Lehrkraft hat den Raum beendet.');
      clearStudentSession(roomCode);
    };
    const onRemoved = (payload: { reason?: string }) => {
      removedRef.current = true;
      setRoom(null);
      setStatus('removed');
      setMessage(payload?.reason ?? 'Die Lehrkraft hat dich aus dem Raum genommen.');
      clearStudentSession(roomCode);
    };

    socket.on('room:update', onUpdate);
    socket.on('room:closed', onClosed);
    socket.on('you:removed', onRemoved);
    return () => {
      active = false;
      socket.off('room:update', onUpdate);
      socket.off('room:closed', onClosed);
      socket.off('you:removed', onRemoved);
    };
  }, [session, online, roomCode]);

  useEffect(() => {
    setSubmitted(false);
    setBurst(false);
  }, [room?.round.id]);

  useEffect(() => {
    if (!room) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [room?.status, room?.round.id, room?.questionNumber]);

  useEffect(() => {
    if (room?.status === 'ended' && !refreshedResults.current) {
      refreshedResults.current = true;
      void refreshPlayer();
    }
    if (room?.status !== 'ended') refreshedResults.current = false;
  }, [room?.status, refreshPlayer]);

  useEffect(
    () => () => {
      if (burstTimer.current) window.clearTimeout(burstTimer.current);
    },
    [],
  );

  const me = room?.students.find((student) => student.id === session?.studentId) ?? null;
  const studentName = session?.name || player?.name || 'Kind';
  const winnerIsMe = Boolean(room && room.round.winnerId === session?.studentId);
  const myBuzz = room?.round.buzzes.find((buzz) => buzz.studentId === session?.studentId) ?? null;
  const excludedThisRound = Boolean(
    room && session && room.round.excluded.includes(session.studentId),
  );

  useEffect(() => {
    if (winnerIsMe) {
      setCelebrate(true);
      const timer = window.setTimeout(() => setCelebrate(false), 4600);
      return () => window.clearTimeout(timer);
    }
    if (!room?.round.winnerId) setCelebrate(false);
    return undefined;
  }, [winnerIsMe, room?.round.winnerId]);

  useEffect(() => {
    if (room?.status === 'ended') setCelebrate(false);
  }, [room?.status]);

  const roundState = room?.round.state ?? 'idle';
  const winnerVisible =
    roundState === 'winner' || roundState === 'scored' || roundState === 'wrong';
  const speedWindow =
    roundState === 'winner' && Boolean(room?.round.speedOpen) && !room?.paused;
  const canBuzz =
    Boolean(room) &&
    !room?.paused &&
    !excludedThisRound &&
    !myBuzz &&
    (roundState === 'armed' || speedWindow);

  const buzz = async () => {
    if (!room || submitted || !canBuzz) return;
    setSubmitted(true);
    setBurst(true);
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
    burstTimer.current = window.setTimeout(() => setBurst(false), 950);
    try {
      navigator.vibrate?.(45);
    } catch {
      /* not supported */
    }
    const result = await emitAck<{
      ms: number;
      rank: number;
      points: number;
      isFirst: boolean;
    }>('student:buzz', {
      code: roomCode,
      roundId: room.round.id,
    });
    if (!result.ok) {
      notify(result.error ?? 'Das hat nicht geklappt.');
      setSubmitted(false);
      return;
    }
    notify(
      result.isFirst
        ? `Du warst am schnellsten! +${result.points} Speed-Punkte`
        : `Platz ${result.rank} · +${result.points} Speed-Punkte`,
    );
  };

  const markReady = async (): Promise<boolean> => {
    if (readyBusy) return false;
    setReadyBusy(true);
    const result = await emitAck('student:ready', { code: roomCode });
    setReadyBusy(false);
    if (!result.ok) {
      notify(result.error ?? 'Das hat nicht geklappt.');
      return false;
    }
    return true;
  };

  const leave = async () => {
    setConfirmLeave(false);
    const result = await emitAck('student:leave', { code: roomCode });
    if (!result.ok && online) notify(result.error ?? 'Der Raum konnte nicht verlassen werden.');
    clearStudentSession(roomCode);
    navigate('/');
  };

  const renderGame = () => {
    if (!room) return null;

    if (room.paused) {
      return (
        <div className="student-status-card">
          <span className="status-emoji" aria-hidden="true">
            ⏸️
          </span>
          <h2>Pause</h2>
          <p>Die Lehrkraft setzt das Spiel gleich fort.</p>
          <p className="waiting">
            Warte auf die Lehrkraft<span className="dots" aria-hidden="true">…</span>
          </p>
        </div>
      );
    }

    if (excludedThisRound && (roundState === 'armed' || roundState === 'winner')) {
      return (
        <div className="buzzer-stage">
          <div className="buzzer-locked" aria-hidden="true">
            <span>🙋</span>
          </div>
          <h2 className="locked-title">Du bist schon dran gewesen</h2>
          <p className="waiting">
            In dieser Frage hattest du deinen Versuch. Warte auf die nächste Frage
            <span className="dots" aria-hidden="true">
              …
            </span>
          </p>
        </div>
      );
    }

    if ((roundState === 'armed' || speedWindow) && !myBuzz) {
      const firstAlreadyTaken = roundState === 'winner';
      return (
        <div
          className={`buzzer-stage ${player?.effectClass ?? 'effect-classic'}${
            burst ? ' is-bursting' : ''
          }`}
        >
          {firstAlreadyTaken ? (
            <p className="speed-chance">
              <span aria-hidden="true">🏁</span> Der erste Platz ist vergeben. Jetzt zählen noch
              deine Speed-Punkte!
            </p>
          ) : null}
          <button
            type="button"
            className={`buzzer-btn buzzer-skin ${player?.skinClass ?? 'skin-classic'}${
              submitted ? ' is-sent' : ''
            }`}
            onClick={() => void buzz()}
            disabled={submitted}
          >
            <span className="buzzer-glow" aria-hidden="true" />
            <span className="buzzer-icon" aria-hidden="true">
              {submitted ? '⏳' : '👆'}
            </span>
            <span className="buzzer-text">{submitted ? 'GESENDET!' : 'JETZT BUZZERN!'}</span>
            <span className="buzzer-sub">
              {submitted ? 'Warte kurz …' : 'Drück so schnell du kannst!'}
            </span>
          </button>
          <span className="buzz-burst-art" aria-hidden="true">
            <span>✨</span>
            <span>
              <CoinIcon />
            </span>
            <span>⭐</span>
            <span>🎉</span>
          </span>
          <p className="buzzer-hint">
            {firstAlreadyTaken
              ? 'Nur der erste Platz gewinnt die Antwort. Deine Zeit bringt Speed-Punkte.'
              : 'Der erste Druck darf antworten. Jede gemessene Zeit bringt Speed-Punkte.'}
          </p>
        </div>
      );
    }

    if (winnerVisible) {
      const result = room.round.result;

      if (myBuzz) {
        const ownTime = myBuzz.ms;
        const isFirst = winnerIsMe;
        return (
          <div
            className={`student-status-card winner-view${isFirst ? ' is-me' : ''}${
              result === 'correct' ? ' is-correct' : result === 'wrong' ? ' is-wrong' : ''
            } ${player?.effectClass ?? 'effect-classic'}`}
            role="status"
            aria-live="polite"
          >
            <span className="status-emoji" aria-hidden="true">
              {isFirst ? '🎉' : '⚡'}
            </span>
            <h2>
              {isFirst
                ? 'Du warst am schnellsten!'
                : `Platz ${myBuzz.rank}! ${room.round.winnerName} war zuerst dran.`}
            </h2>
            {isFirst && roundState === 'winner' ? (
              <p className="big-line">Du darfst antworten!</p>
            ) : null}
            <div className="my-speed-result">
              <span className="winner-time">⚡ {formatMs(ownTime)}</span>
              <span className="speed-points">+{myBuzz.points} Speed-Punkte</span>
            </div>

            {result === 'correct' ? (
              <p className="result-line ok">
                ✅ Richtig! {isFirst ? '+50 Punkte für dich' : `${room.round.winnerName} bekommt +50 Punkte`}
              </p>
            ) : null}
            {result === 'wrong' ? (
              <p className="result-line bad">❌ Leider falsch. Die Lehrkraft entscheidet weiter.</p>
            ) : null}

            {roundState === 'winner' ? (
              <p className="waiting">
                {isFirst ? 'Gib deine Antwort. ' : ''}Warte auf die Lehrkraft
                <span className="dots" aria-hidden="true">…</span>
              </p>
            ) : null}
          </div>
        );
      }

      return (
        <div
          className={`student-status-card winner-view${
            result === 'correct' ? ' is-correct' : result === 'wrong' ? ' is-wrong' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="status-emoji" aria-hidden="true">🏆</span>
          <h2>{room.round.winnerName} war schneller!</h2>
          {room.round.winnerMs !== null ? (
            <span className="winner-time">⚡ {formatMs(room.round.winnerMs)}</span>
          ) : null}
          {result === 'correct' ? (
            <p className="result-line ok">✅ Richtig! {room.round.winnerName} bekommt +50 Punkte.</p>
          ) : null}
          {result === 'wrong' ? (
            <p className="result-line bad">❌ Leider falsch. Gleich geht es weiter.</p>
          ) : null}
          <p className="waiting">
            Warte auf die Lehrkraft<span className="dots" aria-hidden="true">…</span>
          </p>
        </div>
      );
    }

    return (
      <div className="buzzer-stage">
        <div className="buzzer-locked" aria-hidden="true">
          <span>🔒</span>
        </div>
        <h2 className="locked-title">Buzzer gesperrt</h2>
        <p className="waiting">
          {room.question ? 'Warte auf die Freigabe' : 'Warte auf die erste Frage'}
          <span className="dots" aria-hidden="true">…</span>
        </p>
      </div>
    );
  };

  if (!session) {
    return (
      <div className="page">
        <main className="shell center-screen">
          <div className="panel loading-card">
            <span className="spinner" aria-hidden="true" />
            <h1>Weiterleitung …</h1>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="page student-page">
      <header className="student-bar">
        <div className="student-bar-left">
          <Logo link={false} />
          {room ? <span className="chip chip-code">{room.code}</span> : null}
        </div>
        <div className="student-bar-right">
          {me ? (
            <span className="score-badge" title="Deine Punkte">
              <small>Deine Punkte</small>
              <strong key={me.score}>{me.score}</strong>
            </span>
          ) : null}
          <span className="student-chip">
            <Avatar
              name={studentName}
              emoji={player?.avatarEmoji}
              frameClass={player?.frameClass}
              size="sm"
            />
            <span>{studentName}</span>
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setConfirmLeave(true)}
            title="Raum verlassen"
            aria-label="Raum verlassen"
          >
            🚪
          </button>
        </div>
      </header>

      {status === 'connecting' && !room ? (
        <main className="student-main center-screen">
          <div className="student-status-card">
            <span className="spinner" aria-hidden="true" />
            <h2>Du kommst in den Raum …</h2>
            <p className="muted">Einen kleinen Moment bitte.</p>
          </div>
        </main>
      ) : null}

      {status === 'error' ? (
        <main className="student-main center-screen">
          <div className="student-status-card">
            <span className="status-emoji" aria-hidden="true">🙈</span>
            <h2>Das hat nicht geklappt</h2>
            <p>{message}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                clearStudentSession(roomCode);
                navigate(`/beitreten?code=${roomCode}`);
              }}
            >
              Neu beitreten
            </button>
          </div>
        </main>
      ) : null}

      {status === 'removed' ? (
        <main className="student-main center-screen">
          <div className="student-status-card">
            <span className="status-emoji" aria-hidden="true">👋</span>
            <h2>Du bist nicht mehr im Raum</h2>
            <p>{message}</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
              Zur Startseite
            </button>
          </div>
        </main>
      ) : null}

      {room && status === 'ready' && room.status === 'lobby' ? (
        <main className="student-main">
          <section className="student-lobby">
            <span className="eyebrow">Warteraum</span>
            <h1>{room.gameName}</h1>
            <p className="lobby-teacher">Lehrkraft: {room.teacherName}</p>

            <div className="student-me">
              <Avatar
                name={studentName}
                emoji={player?.avatarEmoji}
                frameClass={player?.frameClass}
                size="lg"
                ring
              />
              <div>
                <span className="mini-label">Du bist dabei</span>
                <strong>{studentName}</strong>
              </div>
            </div>

            <div className="waiting-card">
              <span className="waiting-emoji" aria-hidden="true">⏳</span>
              <p className="waiting-big">
                Warte auf die Lehrkraft<span className="dots" aria-hidden="true">…</span>
              </p>
              <p className="muted">Gleich geht es los. Bleib einfach hier.</p>
            </div>

            <div className="lobby-people">
              <div className="panel-head">
                <h2>Wer ist noch da?</h2>
                <span className="count-chip">{studentCount(room.students.length)}</span>
              </div>
              <ul className="people-grid">
                {room.students.map((student) => (
                  <li key={student.id} className={student.online ? '' : 'is-offline'}>
                    <Avatar
                      name={student.name}
                      emoji={student.avatarEmoji}
                      frameClass={student.frameClass}
                      size="sm"
                      online={student.online}
                    />
                    <span>
                      {student.name}
                      {student.id === session.studentId ? <span className="you-tag">Du</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="room-code-small">Dein Raumcode: <strong>{room.code}</strong></p>
          </section>
        </main>
      ) : null}

      {room && status === 'ready' && room.status === 'playing' ? (
        <main className="student-main">
          <div className="student-game">
            {room.question ? (
              <div className="student-question">
                <span className="round-chip">Frage {room.questionNumber}</span>
                <p>{room.question}</p>
              </div>
            ) : null}
            {renderGame()}
          </div>
        </main>
      ) : null}

      {room && status === 'ready' && room.status === 'ended' ? (
        <main className="student-main results-main">
          {room.results ? (
            <GameResults
              results={room.results}
              gameName={room.gameName}
              role="student"
              youId={session.studentId}
              onReady={markReady}
              ready={Boolean(me?.ready)}
            />
          ) : (
            <div className="student-status-card">
              <span className="status-emoji" aria-hidden="true">🏆</span>
              <h2>Das Spiel ist vorbei!</h2>
              <p>Die Ergebnisse werden geladen …</p>
            </div>
          )}
        </main>
      ) : null}

      {celebrate && room?.status !== 'ended' ? <Confetti pieces={28} /> : null}

      <ConfirmDialog
        open={confirmLeave}
        title="Raum verlassen?"
        text="Wenn du während des Spiels gehst, bekommst du für dieses Spiel keine Coins. Du kannst später mit dem Code wieder beitreten."
        confirmLabel="Verlassen"
        danger
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => void leave()}
      />
    </div>
  );
}
