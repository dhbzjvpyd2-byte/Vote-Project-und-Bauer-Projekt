import { Link } from 'react-router-dom';

export default function Logo({ link = true }: { link?: boolean }) {
  const mark = (
    <span className="logo">
      <span className="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 48 48" width="34" height="34" fill="none">
          <defs>
            <linearGradient id="logo-grad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop stopColor="#22d3ee" />
              <stop offset="0.5" stopColor="#6366f1" />
              <stop offset="1" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          <rect width="48" height="48" rx="14" fill="url(#logo-grad)" />
          <circle cx="24" cy="23" r="9" stroke="white" strokeWidth="3.6" />
          <path
            d="M24 14v-4.5M13.4 23H9M39 23h-4.5M17 33h14"
            stroke="white"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="logo-word">
        Schul<span>Buzzer</span>
      </span>
    </span>
  );

  if (!link) return mark;
  return (
    <Link to="/" className="logo-link" aria-label="Zur Startseite von SchulBuzzer">
      {mark}
    </Link>
  );
}
