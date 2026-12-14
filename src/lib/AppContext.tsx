import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import CoinIcon from '../components/CoinIcon';
import { api } from './api';
import { socket } from './socket';
import {
  clearPlayerToken,
  loadLastName,
  loadName,
  loadPlayerToken,
  saveLastName,
  saveName,
  savePlayerToken,
} from './storage';
import type { PlayerProfile } from '../types';

export interface ActionResult {
  ok: boolean;
  error?: string;
}

interface AppContextValue {
  name: string;
  player: PlayerProfile | null;
  profileLoading: boolean;
  profileError: string;
  createProfile: (name: string, password: string) => Promise<ActionResult>;
  loginProfile: (name: string, password: string) => Promise<ActionResult>;
  setPassword: (password: string) => Promise<ActionResult>;
  updateName: (name: string) => Promise<ActionResult>;
  applyPlayer: (player: PlayerProfile) => void;
  refreshPlayer: () => Promise<PlayerProfile | null>;
  retryProfile: () => Promise<void>;
  signOutProfile: () => void;
  profileOpen: boolean;
  openProfile: () => void;
  closeProfile: () => void;
  online: boolean;
  showOfflineBanner: boolean;
  notify: (text: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const cleanName = (value: string) =>
  value
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 24);

export function AppProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [name, setName] = useState<string>(() => loadName());
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(() => Boolean(loadPlayerToken()));
  const [profileError, setProfileError] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [online, setOnline] = useState(socket.connected);
  const [everConnected, setEverConnected] = useState(socket.connected);
  const [offlineAfterGrace, setOfflineAfterGrace] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [coinBurst, setCoinBurst] = useState<{ id: number; amount: number } | null>(null);
  const loadingRef = useRef(false);
  const coinTotalRef = useRef<number | null>(null);
  const burstTimer = useRef<number | null>(null);

  const applyPlayer = useCallback((nextPlayer: PlayerProfile) => {
    const previous = coinTotalRef.current;
    if (previous !== null && nextPlayer.coins > previous) {
      const amount = nextPlayer.coins - previous;
      setCoinBurst({ id: Date.now(), amount });
      if (burstTimer.current) window.clearTimeout(burstTimer.current);
      burstTimer.current = window.setTimeout(() => setCoinBurst(null), 4200);
    }
    coinTotalRef.current = nextPlayer.coins;
    setPlayer(nextPlayer);
    setName(nextPlayer.name);
    saveName(nextPlayer.name);
    saveLastName(nextPlayer.name);
  }, []);

  const loadProfile = useCallback(async () => {
    if (loadingRef.current) return;
    const token = loadPlayerToken();
    if (!token) {
      setPlayer(null);
      setProfileError('');
      setProfileLoading(false);
      return;
    }

    loadingRef.current = true;
    setProfileLoading(true);
    setProfileError('');
    const result = await api<{ player: PlayerProfile }>('/api/me');
    if (result.ok) {
      applyPlayer(result.player);
    } else if (result.status === 401) {
      clearPlayerToken();
      setPlayer(null);
      const lastName = loadLastName();
      setName(lastName);
      saveName(lastName);
      setProfileError('');
    } else {
      setProfileError(result.error);
    }
    setProfileLoading(false);
    loadingRef.current = false;
  }, [applyPlayer]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const handleConnect = () => {
      setOnline(true);
      setEverConnected(true);
    };
    const handleDisconnect = () => setOnline(false);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleDisconnect);
    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleDisconnect);
    };
  }, []);

  // The server pushes a fresh profile when a game ends. A light poll is the
  // fallback for a dropped socket or a game that unloads this tab.
  useEffect(() => {
    if (!online) return undefined;
    const token = loadPlayerToken();
    socket.emit('player:subscribe', { token });
    const onPlayerUpdate = (payload: { player?: PlayerProfile }) => {
      if (payload?.player) applyPlayer(payload.player);
    };
    socket.on('player:update', onPlayerUpdate);
    return () => {
      socket.off('player:update', onPlayerUpdate);
    };
  }, [online, player?.id, applyPlayer]);

  useEffect(
    () => () => {
      if (burstTimer.current) window.clearTimeout(burstTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (online) {
      setOfflineAfterGrace(false);
      return undefined;
    }
    // Show the connection message even if the first connection never works.
    const timer = window.setTimeout(() => setOfflineAfterGrace(true), 4500);
    return () => window.clearTimeout(timer);
  }, [online]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((text: string) => setToast({ id: Date.now(), text }), []);

  const createProfile = useCallback(
    async (nextName: string, password: string): Promise<ActionResult> => {
      const clean = cleanName(nextName);
      if (clean.length < 2) {
        return { ok: false, error: 'Dein Name braucht mindestens 2 Zeichen.' };
      }
      if (password.length < 4) {
        return { ok: false, error: 'Dein Passwort braucht mindestens 4 Zeichen.' };
      }
      const result = await api<{ token: string; player: PlayerProfile }>('/api/players', {
        method: 'POST',
        body: { name: clean, password },
        token: null,
      });
      if (!result.ok) return { ok: false, error: result.error };
      savePlayerToken(result.token);
      applyPlayer(result.player);
      setProfileError('');
      setProfileLoading(false);
      notify(`Willkommen, ${result.player.name}! 🎉`);
      return { ok: true };
    },
    [applyPlayer, notify],
  );

  const loginProfile = useCallback(
    async (nextName: string, password: string): Promise<ActionResult> => {
      const clean = cleanName(nextName);
      if (clean.length < 2) {
        return { ok: false, error: 'Dein Name braucht mindestens 2 Zeichen.' };
      }
      if (password.length < 4) {
        return { ok: false, error: 'Dein Passwort braucht mindestens 4 Zeichen.' };
      }
      const result = await api<{ token: string; player: PlayerProfile }>('/api/login', {
        method: 'POST',
        body: { name: clean, password },
        token: null,
      });
      if (!result.ok) return { ok: false, error: result.error };
      savePlayerToken(result.token);
      applyPlayer(result.player);
      setProfileError('');
      setProfileLoading(false);
      notify(`Willkommen zurück, ${result.player.name}! 👋`);
      return { ok: true };
    },
    [applyPlayer, notify],
  );

  const setPassword = useCallback(
    async (password: string): Promise<ActionResult> => {
      if (!player) return { ok: false, error: 'Dein Profil wird noch geladen.' };
      if (password.length < 4) {
        return { ok: false, error: 'Dein Passwort braucht mindestens 4 Zeichen.' };
      }
      const result = await api<{ player: PlayerProfile }>('/api/me/password', {
        method: 'POST',
        body: { password },
      });
      if (!result.ok) return { ok: false, error: result.error };
      applyPlayer(result.player);
      notify('Dein Passwort ist gespeichert.');
      return { ok: true };
    },
    [applyPlayer, notify, player],
  );

  const updateName = useCallback(
    async (nextName: string): Promise<ActionResult> => {
      const clean = cleanName(nextName);
      if (clean.length < 2) {
        return { ok: false, error: 'Dein Name braucht mindestens 2 Zeichen.' };
      }
      if (!player) return { ok: false, error: 'Dein Profil wird noch geladen.' };
      const result = await api<{ player: PlayerProfile }>('/api/me', {
        method: 'PATCH',
        body: { name: clean },
      });
      if (!result.ok) return { ok: false, error: result.error };
      applyPlayer(result.player);
      notify('Dein Name wurde gespeichert.');
      return { ok: true };
    },
    [applyPlayer, notify, player],
  );

  const refreshPlayer = useCallback(async (): Promise<PlayerProfile | null> => {
    if (!loadPlayerToken()) return null;
    const result = await api<{ player: PlayerProfile }>('/api/me');
    if (result.ok) {
      applyPlayer(result.player);
      return result.player;
    }
    if (result.status === 401) {
      clearPlayerToken();
      setPlayer(null);
      const lastName = loadLastName();
      setName(lastName);
      saveName(lastName);
    }
    return null;
  }, [applyPlayer]);

  // A light poll keeps coins current in every tab, even when the socket drops.
  useEffect(() => {
    if (!player) return undefined;
    const refresh = () => {
      if (document.visibilityState === 'visible') void refreshPlayer();
    };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [player?.id, refreshPlayer]);

  const retryProfile = useCallback(async () => {
    setProfileError('');
    await loadProfile();
  }, [loadProfile]);

  const signOutProfile = useCallback(() => {
    clearPlayerToken();
    socket.emit('player:subscribe', { token: '' });
    coinTotalRef.current = null;
    setCoinBurst(null);
    setPlayer(null);
    const lastName = loadLastName();
    setName(lastName);
    saveName(lastName);
    setProfileError('');
    setProfileLoading(false);
  }, []);

  const openProfile = useCallback(() => setProfileOpen(true), []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);

  return (
    <AppContext.Provider
      value={{
        name,
        player,
        profileLoading,
        profileError,
        createProfile,
        loginProfile,
        setPassword,
        updateName,
        applyPlayer,
        refreshPlayer,
        retryProfile,
        signOutProfile,
        profileOpen,
        openProfile,
        closeProfile,
        online,
        showOfflineBanner: !online && (everConnected || offlineAfterGrace),
        notify,
      }}
    >
      {children}
      {coinBurst && !/^\/(lehrer|schueler)\//.test(location.pathname) ? (
        <div className="coin-burst" role="status" aria-live="polite" key={coinBurst.id}>
          <span className="coin-burst-icon">
            <CoinIcon />
          </span>
          <span className="coin-burst-copy">
            <strong>+{coinBurst.amount} Coins</strong>
            <small>auf deinem Profil</small>
          </span>
        </div>
      ) : null}
      {toast ? (
        <div className="toast" role="status" key={toast.id}>
          <span aria-hidden="true">💡</span> {toast.text}
        </div>
      ) : null}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp muss innerhalb von AppProvider verwendet werden.');
  return value;
}
