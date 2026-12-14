import type { Student } from '../types';
import { pointCount } from '../lib/format';
import Avatar from './Avatar';

interface RankingProps {
  students: Student[];
  youId?: string | null;
  editable?: boolean;
  onAdjust?: (studentId: string, delta: number) => void;
  emptyText?: string;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export default function Ranking({
  students,
  youId,
  editable = false,
  onAdjust,
  emptyText = 'Noch sind keine Kinder im Raum.',
}: RankingProps) {
  const sorted = [...students].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);

  if (sorted.length === 0) {
    return <p className="ranking-empty">{emptyText}</p>;
  }

  return (
    <ol className="ranking">
      {sorted.map((student, index) => (
        <li
          key={student.id}
          className={`rank-row${index === 0 && student.score > 0 ? ' is-leader' : ''}${
            student.id === youId ? ' is-you' : ''
          }`}
        >
          <span className="rank-index" aria-label={`Platz ${index + 1}`}>
            {index < 3 ? MEDALS[index] : index + 1}
          </span>
          <Avatar
            name={student.name}
            emoji={student.avatarEmoji}
            frameClass={student.frameClass}
            size="md"
            online={student.online}
          />
          <span className="rank-name">
            {student.name}
            {student.id === youId ? <span className="you-tag">Du</span> : null}
          </span>
          {editable && onAdjust ? (
            <span className="rank-adjust">
              <button
                type="button"
                className="mini-btn"
                onClick={() => onAdjust(student.id, -1)}
                disabled={student.score <= 0}
                aria-label={`Einen Punkt von ${student.name} abziehen`}
              >
                −
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onAdjust(student.id, 1)}
                aria-label={`${student.name} einen Punkt geben`}
              >
                +
              </button>
            </span>
          ) : null}
          <span className="rank-score" title={pointCount(student.score)}>
            {student.score}
            <small>Pkt.</small>
          </span>
        </li>
      ))}
    </ol>
  );
}
