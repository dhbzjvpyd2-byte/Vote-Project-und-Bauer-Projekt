import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import CoinIcon from '../components/CoinIcon';
import ConfirmDialog from '../components/ConfirmDialog';
import Confetti from '../components/Confetti';
import ItemVisual from '../components/ItemVisual';
import { api } from '../lib/api';
import { useApp } from '../lib/AppContext';
import type { PlayerProfile, ShopItem, ShopItemType } from '../types';

const TYPE_LABEL: Record<ShopItemType, string> = {
  skin: 'Buzzer-Skins',
  avatar: 'Avatare',
  background: 'Hintergründe',
  effect: 'Buzz-Effekte',
  frame: 'Profilrahmen',
};

const FILTERS: { id: 'all' | ShopItemType; label: string }[] = [
  { id: 'all', label: 'Alle Extras' },
  { id: 'skin', label: 'Buzzer-Skins' },
  { id: 'avatar', label: 'Avatare' },
  { id: 'background', label: 'Hintergründe' },
  { id: 'effect', label: 'Buzz-Effekte' },
  { id: 'frame', label: 'Rahmen' },
];

export default function Shop() {
  const { player, applyPlayer, notify } = useApp();
  const [items, setItems] = useState<ShopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState<'all' | ShopItemType>('all');
  const [buyTarget, setBuyTarget] = useState<ShopItem | null>(null);
  const [unlocked, setUnlocked] = useState<ShopItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [equipBusy, setEquipBusy] = useState(false);

  const loadShop = async () => {
    setLoading(true);
    setLoadError('');
    const result = await api<{ items: ShopItem[] }>('/api/shop', { token: null });
    if (result.ok) setItems(result.items);
    else setLoadError(result.error);
    setLoading(false);
  };

  useEffect(() => {
    void loadShop();
  }, []);

  const visibleItems = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.type === filter)),
    [filter, items],
  );

  if (!player) return null;

  const equippedId = (item: ShopItem): string => {
    if (item.type === 'skin') return player.equipped.skin;
    if (item.type === 'avatar') return player.equipped.avatar;
    if (item.type === 'background') return player.equipped.background;
    if (item.type === 'effect') return player.equipped.effect;
    return player.equipped.frame;
  };

  const buy = async () => {
    if (!buyTarget) return;
    setBusy(true);
    const result = await api<{ player: PlayerProfile }>('/api/shop/buy', {
      method: 'POST',
      body: { itemId: buyTarget.id },
    });
    setBusy(false);
    if (!result.ok) {
      setBuyTarget(null);
      notify(result.error);
      return;
    }
    applyPlayer(result.player);
    setUnlocked(buyTarget);
    setBuyTarget(null);
  };

  const equip = async (item: ShopItem, fromUnlock = false) => {
    setEquipBusy(true);
    const result = await api<{ player: PlayerProfile }>('/api/shop/equip', {
      method: 'POST',
      body: { itemId: item.id },
    });
    setEquipBusy(false);
    if (!result.ok) {
      notify(result.error);
      return;
    }
    applyPlayer(result.player);
    notify(`${item.name} ist jetzt ausgerüstet. ✨`);
    if (fromUnlock) setUnlocked(null);
  };

  return (
    <div className="page shop-page">
      <AppHeader backTo="/" backLabel="Startseite" />

      <main className="shell">
        <section className="shop-head">
          <div>
            <span className="eyebrow">Deine Belohnungen</span>
            <h1>🛍️ Buzzer-Shop</h1>
            <p>
              Verdiene Coins durch Mitspielen, schnelles Buzzern und richtige Antworten. Hier
              machst du dein Profil einzigartig.
            </p>
          </div>
          <div className="shop-wallet" aria-label={`Dein Guthaben: ${player.coins} Coins`}>
            <span aria-hidden="true">
              <CoinIcon />
            </span>
            <strong>{player.coins}</strong>
            <small>deine Buzzer-Coins</small>
            <Link to="/profil" className="text-btn">
              Mein Profil
            </Link>
          </div>
        </section>

        <div className="shop-filter-row" role="tablist" aria-label="Shop-Kategorien">
          {FILTERS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={filter === entry.id}
              className={filter === entry.id ? 'is-active' : ''}
              onClick={() => setFilter(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="panel shop-loading">
            <span className="spinner" aria-hidden="true" />
            <p>Der Shop wird geöffnet …</p>
          </div>
        ) : loadError ? (
          <div className="panel shop-loading">
            <span className="error-emoji" aria-hidden="true">
              🙈
            </span>
            <h2>Shop nicht erreichbar</h2>
            <p>{loadError}</p>
            <button type="button" className="btn btn-primary" onClick={() => void loadShop()}>
              Noch einmal versuchen
            </button>
          </div>
        ) : (
          <>
            {visibleItems.length === 0 ? (
              <p className="ranking-empty">In dieser Kategorie gibt es noch keine Extras.</p>
            ) : (
              <section className="shop-grid" aria-label="Extras">
                {visibleItems.map((item) => {
                  const owned = player.owned.includes(item.id);
                  const equipped = equippedId(item) === item.id;
                  const missing = Math.max(0, item.price - player.coins);
                  return (
                    <article
                      key={item.id}
                      className={`shop-card type-${item.type}${owned ? ' is-owned' : ''}${
                        equipped ? ' is-equipped' : ''
                      }`}
                    >
                      <div className="shop-card-visual">
                        <ItemVisual item={item} player={player} />
                        {equipped ? <span className="shop-equipped-tag">Ausgerüstet</span> : null}
                      </div>
                      <div className="shop-card-body">
                        <span className="shop-type">{TYPE_LABEL[item.type]}</span>
                        <h2>{item.name}</h2>
                        <p>{item.description}</p>
                      </div>
                      <div className="shop-card-footer">
                        <span className={`shop-price${item.price === 0 ? ' is-free' : ''}`}>
                          {item.price === 0 ? (
                            'Gratis'
                          ) : (
                            <>
                              <CoinIcon /> {item.price}
                            </>
                          )}
                        </span>
                        {equipped ? (
                          <button type="button" className="btn btn-ghost btn-sm" disabled>
                            Ausgerüstet ✓
                          </button>
                        ) : owned ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void equip(item)}
                            disabled={equipBusy}
                          >
                            {equipBusy ? 'Einen Moment …' : 'Ausrüsten'}
                          </button>
                        ) : missing > 0 ? (
                          <button type="button" className="btn btn-ghost btn-sm" disabled>
                            Noch {missing} Coins
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setBuyTarget(item)}
                          >
                            Kaufen
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

            <section className="shop-info-grid">
              <article className="shop-info-card">
                <CoinIcon />
                <h2>So verdienst du Coins</h2>
                <p>20 Coins für die Teilnahme an einem Spiel.</p>
                <p>30 Coins für deine erste richtige Antwort im Spiel.</p>
                <p>20 Coins für den schnellsten Buzzer des Spiels.</p>
                <p>10 Coins für den zweitschnellsten Buzzer des Spiels.</p>
              </article>
              <article className="shop-info-card">
                <span aria-hidden="true">🎒</span>
                <h2>Deine Sammlung</h2>
                <p>
                  Alles, was du kaufst, gehört zu deinem Profil. Du kannst deine Extras jederzeit
                  wechseln.
                </p>
                <Link className="text-btn" to="/profil">
                  Meine Sammlung ansehen →
                </Link>
              </article>
            </section>
          </>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(buyTarget)}
        title={`${buyTarget?.name ?? 'Extra'} kaufen?`}
        text={
          buyTarget
            ? `${buyTarget.name} kostet ${buyTarget.price} Buzzer-Coins. Du hast ${player.coins} Coins. Nach dem Kauf kannst du den Gegenstand ausrüsten.`
            : ''
        }
        confirmLabel={buyTarget ? `Für ${buyTarget.price} Coins kaufen` : 'Kaufen'}
        busy={busy}
        onCancel={() => {
          if (!busy) setBuyTarget(null);
        }}
        onConfirm={() => void buy()}
      />

      {unlocked ? (
        <div
          className="modal-backdrop unlock-backdrop"
          role="presentation"
          onClick={() => setUnlocked(null)}
        >
          <div
            className="modal unlock-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="unlock-title"
            onClick={(event) => event.stopPropagation()}
          >
            <Confetti pieces={30} />
            <span className="unlock-kicker">Neu freigeschaltet</span>
            <div className="unlock-visual">
              <ItemVisual item={unlocked} player={player} large />
            </div>
            <h2 id="unlock-title">{unlocked.name}</h2>
            <p>Der Gegenstand gehört jetzt dir und bleibt dauerhaft in deinem Profil.</p>
            <p className="unlock-balance">
              <CoinIcon /> Neues Guthaben: <strong>{player.coins}</strong> Coins
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setUnlocked(null)}
                disabled={equipBusy}
              >
                Weiter einkaufen
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void equip(unlocked, true)}
                disabled={equipBusy}
              >
                {equipBusy ? 'Wird ausgerüstet …' : 'Jetzt ausrüsten ✨'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
