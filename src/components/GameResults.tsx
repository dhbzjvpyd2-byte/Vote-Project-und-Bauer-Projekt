import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMs, pointCount, studentCount } from '../lib/format';
import type { GameResultRow, GameResults as GameResultsData } from '../types';
import Avatar from './Avatar';
import CoinIcon from './CoinIcon';
import Confetti from './Confetti';

interface GameResultsProps {
  results: GameResultsData;
  gameName: string;
  role: 'teacher' | 'student' | 'present';
  youId?: string | null;
  onRestart?: () => void;
  onDelete?: () => void;
  onReady?: () => Promise<boolean>;
  ready?: boolean;
  readyCount?: number;
  busy?: boolean;
}

const MEDALS = ['🥇', '🥈', '🥉'];

function podiumRow(rows: GameResultRow[], index: number): GameResultRow | null {
  return rows[index] ?? null;
}

export default function GameResults({
  results,
  gameName,
  role,
  youId,
  onRestart,
  onDelete,
  onReady,
  ready = false,
  readyCount,
  busy = false,
}: GameResultsProps) {
  const [readyBusy, setReadyBusy] = useState(false);
  const rows = results.rows;
  const youRow = youId ? rows.find((row) => row.studentId === youId) ?? null : null;
  const first = podiumRow(rows, 0);
  const podiumOrder = [podiumRow(rows, 1), first, podiumRow(rows, 2)].filter(
    (row): row is GameResultRow => Boolean(row),
  );

  const handleReady = async () => {
    if (!onReady || readyBusy) return;
    setReadyBusy(true);
    await onReady();
    setReadyBusy(false);
  };

  return (
    <section className={`results${role === 'present' ? ' results-present' : ''}`}>
      <div className="results-glow" aria-hidden="true" />
      <div className="coin-floaties" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <span key={index}>
            <CoinIcon />
          </span>
        ))}
      </div>

      <header className="results-head">
        <span className="eyebrow">Spielergebnis</span>
        <h1>
          <span aria-hidden="true">🏆</span> DAS SPIEL IST VORBEI!
        </h1>
        <p className="results-sub">
          {gameName} · {studentCount(rows.length)} ·{' '}
          {results.questionsShown === 1 ? '1 Frage' : `${results.questionsShown} Fragen`}
        </p>
      </header>

      {youRow ? (
        <div className="results-coin-banner" role="status" aria-live="polite">
          <span className="results-coin-icon">
            <CoinIcon />
          </span>
          <span className="results-coin-copy">
            <strong>+{youRow.coinsEarned} Coins</strong>
            <small>sind auf deinem Profil gespeichert.</small>
          </span>
          <span className="live-chip is-live">
            <span className="live-dot" /> Gespeichert
          </span>
        </div>
      ) : null}

      {first ? (
        <div className="result-podium" aria-label="Die drei besten Plätze">
          {podiumOrder.map((row) => {
            const rank = row.rank;
            const isChampion = rank === 1;
            return (
              <div
                key={row.studentId}
                className={`podium-spot spot-${rank}${
                  isChampion ? ` ${row.effectClass}` : ''
                }${row.studentId === youId ? ' is-you' : ''}`}
              >
                <span className="podium-medal" aria-hidden="true">
                  {MEDALS[rank - 1] ?? rank}
                </span>
                <Avatar
                  name={row.name}
                  emoji={row.avatarEmoji}
                  frameClass={row.frameClass}
                  size={isChampion ? 'xl' : 'lg'}
                  ring={isChampion}
                />
                <span className="podium-name">{row.name}</span>
                <strong className="podium-score">{row.score} Punkte</strong>
                <span className="podium-coins">
                  <CoinIcon /> {row.coinsEarned} Coins
                </span>
                <div className="podium-block">
                  <span>{isChampion ? 'GOLD' : rank === 2 ? 'SILBER' : 'BRONZE'}</span>
                  <strong>{rank}</strong>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {youRow ? (
        <div className="my-result-card" aria-live="polite">
          <span className="my-result-kicker">Dein Ergebnis</span>
          <p>
            Platz <strong>{youRow.rank}</strong> · <strong>{youRow.score}</strong> Punkte ·{' '}
            <strong>{youRow.coinsEarned}</strong> Coins verdient
          </p>
          <span className="my-result-note">
            <CoinIcon /> Die Coins wurden deinem Profil gutgeschrieben.
          </span>
        </div>
      ) : null}

      <div className="results-grid">
        <section className="panel results-list-panel">
          <div className="panel-head">
            <div>
              <h2>Rangliste</h2>
              <p className="muted small">Punkte, richtige Antworten und Coins</p>
            </div>
            <span className="count-chip">{rows.length}</span>
          </div>

          {rows.length === 0 ? (
            <p className="ranking-empty">Es waren keine Kinder im Spiel.</p>
          ) : (
            <div className="results-table">
              <div className="results-table-head" aria-hidden="true">
                <span>Platz</span>
                <span>Name</span>
                <span>Punkte</span>
                <span>Richtig</span>
                <span>Coins</span>
              </div>
              <ol className="results-rows">
                {rows.map((row) => (
                  <li
                    key={row.studentId}
                    className={`result-row place-${row.rank}${
                      row.studentId === youId ? ' is-you' : ''
                    }`}
                    style={{ animationDelay: `${Math.min(row.rank, 8) * 60}ms` }}
                  >
                    <span className={`result-rank rank-${row.rank}`}>
                      {MEDALS[row.rank - 1] ?? row.rank}
                    </span>
                    <span className="result-person">
                      <Avatar
                        name={row.name}
                        emoji={row.avatarEmoji}
                        frameClass={row.frameClass}
                        size="sm"
                      />
                      <span className="result-name">
                        {row.name}
                        {row.studentId === youId ? <span className="you-tag">Du</span> : null}
                      </span>
                    </span>
                    <span className="result-stat result-points" title={pointCount(row.score)}>
                      <small>Punkte</small>
                      <strong>{row.score}</strong>
                    </span>
                    <span className="result-stat result-correct">
                      <small>Richtig</small>
                      <strong>{row.correctAnswers}</strong>
                    </span>
                    <span
                      className="result-stat result-coins"
                      title={`Teilnahme: ${row.coinParts.participation} · Erste richtige Antwort: ${row.coinParts.firstCorrect} · Schnellster: ${row.coinParts.fastest} · Zweiter: ${row.coinParts.second}`}
                    >
                      <small>Coins</small>
                      <strong>
                        <CoinIcon /> {row.coinsEarned}
                      </strong>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>

        <section className="panel fastest-panel">
          <div className="fastest-title">
            <span aria-hidden="true">⚡</span>
            <h2>DIE 5 SCHNELLSTEN BUZZER!</h2>
          </div>
          <p className="muted small">
            Die schnellste gemessene Zeit jedes Spielers. Gemessen ab der Buzzer-Freigabe.
          </p>

          {results.fastest.length === 0 ? (
            <p className="ranking-empty">In diesem Spiel wurde nicht gebuzzert.</p>
          ) : (
            <ol className="fastest-list">
              {results.fastest.map((entry) => (
                <li key={entry.studentId} className={entry.studentId === youId ? 'is-you' : ''}>
                  <span className="fastest-rank">
                    {MEDALS[entry.rank - 1] ?? (
                      <span className="fastest-number">{entry.rank}</span>
                    )}
                  </span>
                  <Avatar
                    name={entry.name}
                    emoji={entry.avatarEmoji}
                    frameClass={entry.frameClass}
                    size="sm"
                  />
                  <span className="fastest-name">
                    {entry.name}
                    {entry.studentId === youId ? <span className="you-tag">Du</span> : null}
                  </span>
                  <strong className="fastest-time">⚡ {formatMs(entry.bestMs)}</strong>
                </li>
              ))}
            </ol>
          )}

          <div className="speed-rules">
            <span className="mini-label">So gibt es Speed-Punkte</span>
            <div className="speed-rule-grid">
              <span>🥇 1. Platz <strong>100</strong></span>
              <span>🥈 2. Platz <strong>80</strong></span>
              <span>🥉 3. Platz <strong>60</strong></span>
              <span>4. Platz <strong>40</strong></span>
              <span>5. Platz <strong>20</strong></span>
              <span>Alle anderen <strong>10</strong></span>
            </div>
            <p className="field-hint">
              Richtig antworten bringt zusätzlich 50 Punkte. Pro Spiel: 20 Teilnahme-Coins, 30
              Coins für die erste richtige Antwort, 20 Coins für den schnellsten und 10 Coins für
              den zweitschnellsten Buzzer.
            </p>
          </div>
        </section>
      </div>

      <div className="results-actions">
        {role === 'teacher' ? (
          <>
            {typeof readyCount === 'number' ? (
              <p className="ready-count">
                {readyCount > 0
                  ? `${readyCount} ${readyCount === 1 ? 'Kind ist' : 'Kinder sind'} bereit für die nächste Runde.`
                  : 'Die Kinder können hier „Noch eine Runde spielen“ wählen.'}
              </p>
            ) : null}
            <button
              type="button"
              className="btn btn-primary btn-xl"
              onClick={onRestart}
              disabled={busy}
            >
              🔁 Noch eine Runde spielen
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={onDelete}
              disabled={busy}
            >
              Raum löschen
            </button>
            <Link className="btn btn-ghost" to="/">
              Zurück zur Startseite
            </Link>
          </>
        ) : null}

        {role === 'student' ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-xl"
              onClick={() => void handleReady()}
              disabled={ready || readyBusy}
            >
              {ready ? 'Bereit ✓' : readyBusy ? 'Einen Moment …' : '🔁 Noch eine Runde spielen'}
            </button>
            {ready ? (
              <p className="ready-count" role="status">
                Du bist bereit! Warte auf die Lehrkraft.
              </p>
            ) : null}
            <Link className="btn btn-ghost" to="/">
              Zurück zur Startseite
            </Link>
          </>
        ) : null}
      </div>

      {first ? <Confetti pieces={role === 'present' ? 44 : 32} /> : null}
    </section>
  );
}
