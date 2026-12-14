import { Link } from 'react-router-dom';
import { useApp } from '../lib/AppContext';
import Avatar from './Avatar';
import CoinIcon from './CoinIcon';
import Logo from './Logo';

interface AppHeaderProps {
  backTo?: string;
  backLabel?: string;
}

export default function AppHeader({ backTo, backLabel }: AppHeaderProps) {
  const { name, player, online } = useApp();

  return (
    <header className="topbar">
      <div className="topbar-left">
        <Logo />
        {backTo ? (
          <Link to={backTo} className="back-link">
            <span aria-hidden="true">←</span> {backLabel ?? 'Zurück'}
          </Link>
        ) : null}
      </div>
      <div className="topbar-player">
        <span
          className={`live-chip${online ? ' is-live' : ''}`}
          title={online ? 'Live verbunden' : 'Keine Verbindung'}
        >
          <span className="live-dot" aria-hidden="true" />
          {online ? 'Live' : 'Offline'}
        </span>
        {player ? (
          <Link className="coin-chip" to="/shop" title="Zum Buzzer-Shop">
            <CoinIcon />
            <strong key={player.coins}>{player.coins}</strong>
            <small>Coins</small>
          </Link>
        ) : null}
        <Link
          className="profile-chip"
          to="/profil"
          title="Dein Profil öffnen"
          aria-label="Dein Profil öffnen"
        >
          <Avatar
            name={name || '?'}
            emoji={player?.avatarEmoji}
            frameClass={player?.frameClass}
            size="sm"
          />
          <span className="profile-name">
            <strong>{name}</strong>
          </span>
          <span className="profile-edit" aria-hidden="true">
            ›
          </span>
        </Link>
      </div>
    </header>
  );
}
