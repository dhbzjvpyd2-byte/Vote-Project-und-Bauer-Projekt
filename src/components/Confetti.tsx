import { useMemo } from 'react';

const COLORS = ['#22d3ee', '#6366f1', '#a855f7', '#f472b6', '#fbbf24', '#34d399'];

export default function Confetti({ pieces = 44 }: { pieces?: number }) {
  const items = useMemo(
    () =>
      Array.from({ length: pieces }, (_, index) => ({
        id: index,
        left: Math.random() * 100,
        delay: Math.random() * 0.7,
        duration: 2.7 + Math.random() * 1.8,
        size: 6 + Math.random() * 8,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rounded: Math.random() > 0.55,
        drift: (Math.random() - 0.5) * 140,
      })),
    [pieces],
  );

  return (
    <div className="confetti" aria-hidden="true">
      {items.map((item) => (
        <span
          key={item.id}
          className={`confetti-piece${item.rounded ? ' is-round' : ''}`}
          style={{
            left: `${item.left}%`,
            width: `${item.size}px`,
            height: `${item.size * (item.rounded ? 1 : 1.6)}px`,
            background: item.color,
            animationDelay: `${item.delay}s`,
            animationDuration: `${item.duration}s`,
            ['--drift' as string]: `${item.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
