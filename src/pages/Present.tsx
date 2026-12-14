import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import Confetti from '../components/Confetti';
import GameResults from '../components/GameResults';
import QrCode from '../components/QrCode';
import { useApp } from '../lib/AppContext';
import { formatMs, joinUrl, studentCount } from '../lib/format';
import { emitAck, socket } from '../lib/socket';
import { loadTeacherSession } from '../lib/storage';
import type { RoomState } from '../types';

export default function Present() {
  const { code = '' } = useParams<{ code: string }>();
  const roomCode = code.toUpperCase();
  const [searchParams] = useSearchParams();
  const key = searchParams.get('key') ?? '';
  const { online } = useApp();

  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState('');
  const [confetti, setConfetti] = useState(false);
  const prevWinner = useRef<string | null>(null);
  const teacherSession = loadTeacherSession(roomCode);

  useEffect(() => {
    if (!key) {
      setError('Öffne die Präsentation über den Knopf „Präsentation“ im Lehrer-Dashboard.');
      return undefined;
    }
    if (!online) return undefined;

    let active = true;
    const join = async () => {
      const result = await emitAck<{ room: RoomState }>('presenter:join', {
        code: roomCode,
        key,
      });
      if (!active) return;
      if (result.ok) {
        setRoom(result.room);
        setError('');
      } else {
        setError(result.error ?? 'Die Präsentation konnte nicht geöffnet werden.');
      }
    };
    void join();

    const onUpdate = (state: RoomState) => {
      if (state.code === roomCode) setRoom(state);
    };
    const onClosed = () => {
      setRoom(null);
      setError('Dieser Raum wurde beendet.');
    };
    socket.on('room:update', onUpdate);
    socket.on('room:closed', onClosed);
    return () => {
      active = false;
      socket.off('room:update', onUpdate);
      socket.off('room:closed', onClosed);
    };
  }, [roomCode, key, online]);

  useEffect(() => {
    const winner = room?.round.winnerId ?? null;
    if (winner && winner !== prevWinner.current) {
      prevWinner.current = winner;
      setConfetti(true);
      const timer = window.setTimeout(() => setConfetti(false), 5500);
      return () => window.clearTimeout(timer);
    }
    if (!winner) prevWinner.current = null;
    return undefined;
  }, [room?.round.winnerId]);

  useEffect(() => {
    if (room?.status === 'ended') setConfetti(false);
  }, [room?.status]);

  const sorted = room
    ? [...room.students].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
    : [];
  const roundState = room?.round.state ?? 'idle';
  const winnerVisible =
    roundState === 'winner' || roundState === 'scored' || roundState === 'wrong';
  const quizHref = `/lehrer/${roomCode}`;

  if (!room) {
    return (
      <div className="present present-empty">
        <div className="present-error">
          <span aria-hidden="true">🖥️</span>
          <h1>Präsentation</h1>
          <p>{error || 'Einen Moment bitte …'}</p>
          {teacherSession ? (
            <Link className="btn btn-primary" to={quizHref}>
              Zur Steuerung
            </Link>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={`present${room.status === 'ended' ? ' is-ended' : ''}`}>
      <header className="present-bar">
        <div className="present-brand">
          <span className="present-logo" aria-hidden="true">
            ⚡
          </span>
          <div>
            <strong>SchulBuzzer</strong>
            <span>{room.gameName}</span>
          </div>
        </div>
        <div className="present-head-right">
          <span className="present-code-chip">
            Code <strong>{room.code}</strong>
          </span>
          <span className="present-count">{studentCount(room.students.length)}</span>
          {teacherSession ? (
            <Link className="present-close" to={quizHref} title="Zur Steuerung">
              Zur Steuerung
            </Link>
          ) : null}
        </div>
      </header>

      <main className="present-stage">
        {room.status === 'lobby' ? (
          <div className="present-lobby">
            <div>
              <span className="present-eyebrow">Dein Raum ist bereit!</span>
              <h1>Spielt mit!</h1>
              <p className="present-code-big">{room.code}</p>
              <p className="present-hint">
                SchulBuzzer öffnen · Code eingeben · Namen eintippen
              </p>
            </div>
            <div className="present-qr">
              <QrCode value={joinUrl(room.code)} />
              <span>Scannen &amp; mitspielen</span>
            </div>
            {room.students.length > 0 ? (
              <div className="present-joined">
                <span>
                  {room.students.length === 1
                    ? '1 Kind ist schon da:'
                    : `${room.students.length} Kinder sind schon da:`}
                </span>
                <div className="present-avatars">
                  {room.students.slice(0, 10).map((student) => (
                    <span key={student.id} className="present-avatar">
                      <Avatar name={student.name} size="sm" />
                      {student.name}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="present-waiting">Warte auf die ersten Kinder …</p>
            )}
          </div>
        ) : null}

        {room.status === 'playing' ? (
          <div className="present-game">
            <span className="present-round">Frage {room.questionNumber}</span>
            {roundState === 'idle' ? (
              <div className="present-idle">
                <h1>Warte auf die nächste Frage …</h1>
                <p className="present-hint">Die Lehrkraft gibt den Buzzer gleich frei.</p>
              </div>
            ) : (
              <p className="present-question">{room.question}</p>
            )}

            {room.paused ? <div className="present-pause">⏸️ Pause</div> : null}

            {roundState === 'locked' && !room.paused ? (
              <div className="present-locked">🔒 Buzzer gesperrt – gleich geht es los!</div>
            ) : null}

            {roundState === 'armed' && !room.paused ? (
              <div className="present-live">
                <span className="live-dot" aria-hidden="true" />
                BUZZER IST FREI!
              </div>
            ) : null}

            {winnerVisible ? (
              <div
                className={`present-winner${
                  roundState === 'scored'
                    ? ' is-correct'
                    : roundState === 'wrong'
                      ? ' is-wrong'
                      : ''
                }`}
              >
                <span className="present-trophy" aria-hidden="true">
                  🏆
                </span>
                <span className="present-winner-kicker">Schnellster Buzzer!</span>
                <h1>{room.round.winnerName}</h1>
                <p className="present-winner-line">
                  🎉 {room.round.winnerName} hat als erster gebuzzert!
                </p>
                {room.round.winnerMs !== null ? (
                  <span className="present-time">⚡ {formatMs(room.round.winnerMs)}</span>
                ) : null}
                {roundState === 'scored' ? (
                  <p className="present-result">✅ Richtig! +50 Punkte</p>
                ) : null}
                {roundState === 'wrong' ? (
                  <p className="present-result is-bad">❌ Leider falsch</p>
                ) : null}
              </div>
            ) : null}

            {winnerVisible && room.round.buzzes.length > 1 ? (
              <div className="present-round-speeds">
                <span className="mini-label">Speed-Punkte dieser Runde</span>
                <div>
                  {[...room.round.buzzes]
                    .sort((a, b) => a.ms - b.ms || a.rank - b.rank)
                    .slice(0, 5)
                    .map((buzz) => (
                      <span key={`${buzz.studentId}-${buzz.ms}`} className="present-speed-item">
                        <strong>{buzz.name}</strong>
                        <span>{formatMs(buzz.ms)}</span>
                        <em>+{buzz.points}</em>
                      </span>
                    ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {room.status === 'ended' ? (
          room.results ? (
            <div className="present-results-wrap">
              <GameResults
                results={room.results}
                gameName={room.gameName}
                role="present"
              />
            </div>
          ) : (
            <p className="present-hint">Die Ergebnisse werden geladen …</p>
          )
        ) : null}
      </main>

      {sorted.length > 0 && room.status === 'playing' ? (
        <footer className="present-ranking">
          {sorted.slice(0, 5).map((student, index) => (
            <span key={student.id} className="present-rank-item">
              <span className="rank-medal">{['🥇', '🥈', '🥉'][index] ?? index + 1}</span>
              <Avatar name={student.name} size="sm" />
              <span className="present-rank-name">{student.name}</span>
              <strong>{student.score}</strong>
            </span>
          ))}
        </footer>
      ) : null}

      {confetti && room?.status !== 'ended' ? <Confetti pieces={56} /> : null}
    </div>
  );
}
