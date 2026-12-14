import { useApp } from '../lib/AppContext';
import { socket } from '../lib/socket';

export default function ConnectionBanner() {
  const { showOfflineBanner } = useApp();
  if (!showOfflineBanner) return null;

  return (
    <div className="offline-banner" role="alert">
      <span className="offline-dot" aria-hidden="true" />
      <span>Keine Verbindung. Wir versuchen es automatisch erneut …</span>
      <button type="button" className="banner-retry" onClick={() => socket.connect()}>
        Erneut versuchen
      </button>
    </div>
  );
}
