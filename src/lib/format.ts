const AVATAR_COLORS = [
  '#5b6cff',
  '#0ea5e9',
  '#14b8a6',
  '#a855f7',
  '#f472b6',
  '#f59e0b',
  '#22c55e',
  '#ef4444',
];

export function avatarColor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + second).toUpperCase();
}

export function formatMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '';
  return `${(Math.max(0, ms) / 1000).toFixed(2).replace('.', ',')} s`;
}

export function studentCount(count: number): string {
  return count === 1 ? '1 Kind' : `${count} Kinder`;
}

export function pointCount(count: number): string {
  return count === 1 ? '1 Punkt' : `${count} Punkte`;
}

export function joinUrl(code: string): string {
  return `${window.location.origin}/beitreten?code=${encodeURIComponent(code)}`;
}
