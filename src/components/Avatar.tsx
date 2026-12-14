import { avatarColor, initials } from '../lib/format';

interface AvatarProps {
  name: string;
  emoji?: string | null;
  frameClass?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  ring?: boolean;
}

export default function Avatar({
  name,
  emoji = null,
  frameClass = null,
  size = 'md',
  online,
  ring,
}: AvatarProps) {
  const hasFrame = Boolean(frameClass && frameClass !== 'frame-classic');
  return (
    <span
      className={`avatar avatar-${size}${ring ? ' avatar-ring' : ''}${
        emoji ? ' avatar-emoji' : ''
      }${hasFrame ? ` avatar-framed ${frameClass}` : ''}`}
      style={{ background: avatarColor(name) }}
      aria-hidden="true"
    >
      {emoji ? <span className="avatar-glyph">{emoji}</span> : initials(name)}
      {online !== undefined ? (
        <span
          className={`avatar-dot${online ? ' is-online' : ''}`}
          title={online ? 'verbunden' : 'nicht verbunden'}
        />
      ) : null}
    </span>
  );
}
