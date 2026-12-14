import type { PlayerProfile, ShopItem } from '../types';
import Avatar from './Avatar';

interface ItemVisualProps {
  item: ShopItem;
  player?: PlayerProfile | null;
  name?: string;
  large?: boolean;
}

/** A real preview of what the item changes in the game. */
export default function ItemVisual({ item, player, name, large = false }: ItemVisualProps) {
  const displayName = name ?? player?.name ?? 'Du';
  const avatarEmoji = player?.avatarEmoji ?? null;

  if (item.type === 'skin') {
    return (
      <span className={`mini-buzzer ${item.cssClass}${large ? ' is-large' : ''}`} aria-hidden="true">
        <span>{item.emoji}</span>
      </span>
    );
  }

  if (item.type === 'avatar') {
    const emoji = item.id === 'avatar-initials' ? null : item.emoji;
    return (
      <span className={`item-avatar-preview${large ? ' is-large' : ''}`}>
        <Avatar name={displayName} emoji={emoji} size={large ? 'xl' : 'lg'} ring />
      </span>
    );
  }

  if (item.type === 'frame') {
    return (
      <span className={`item-avatar-preview${large ? ' is-large' : ''}`}>
        <Avatar
          name={displayName}
          emoji={avatarEmoji}
          frameClass={item.cssClass}
          size={large ? 'xl' : 'lg'}
        />
      </span>
    );
  }

  if (item.type === 'background') {
    return (
      <span className={`mini-bg ${item.cssClass}${large ? ' is-large' : ''}`} aria-hidden="true">
        <span>{item.emoji}</span>
      </span>
    );
  }

  return (
    <span className={`mini-effect ${item.cssClass}${large ? ' is-large' : ''}`} aria-hidden="true">
      <span>{item.emoji}</span>
      <span>✦</span>
      <span>✦</span>
    </span>
  );
}
