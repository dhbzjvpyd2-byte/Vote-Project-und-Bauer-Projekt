import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import CoinIcon from '../components/CoinIcon';
import ItemVisual from '../components/ItemVisual';
import { api } from '../lib/api';
import { useApp } from '../lib/AppContext';
import { formatMs } from '../lib/format';
import type { ShopItem, ShopItemType } from '../types';

const TYPE_LABEL: Record<ShopItemType, string> = {
  skin: 'Buzzer-Skins',
  avatar: 'Avatare',
  background: 'Hintergründe',
  effect: 'Buzz-Effekte',
  frame: 'Profilrahmen',
};

const TYPE_ORDER: ShopItemType[] = ['skin', 'avatar', 'background', 'effect', 'frame'];

export default function Profile() {
  const { player, name, updateName, applyPlayer, notify, signOutProfile } = useApp();
  const [items, setItems] = useState<ShopItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [nameValue, setNameValue] = useState(name);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState('');
  const [activeType, setActiveType] = useState<ShopItemType>('skin');
  const [equipBusy, setEquipBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const result = await api<{ items: ShopItem[] }>('/api/shop', { token: null });
      if (!active) return;
      if (result.ok) setItems(result.items);
      setLoadingItems(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setNameValue(name);
  }, [name]);

  const equippedIds = useMemo<Record<ShopItemType, string> | null>(() => {
    if (!player) return null;
    return {
      skin: player.equipped.skin,
      avatar: player.equipped.avatar,
      background: player.equipped.background,
      effect: player.equipped.effect,
      frame: player.equipped.frame,
    };
  }, [player]);

  const ownedItems = useMemo(
    () => items.filter((item) => player?.owned.includes(item.id)),
    [items, player],
  );

  const filteredItems = useMemo(
    () => ownedItems.filter((item) => item.type === activeType),
    [activeType, ownedItems],
  );

  if (!player) return null;

  const saveName = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = nameValue.trim();
    if (clean.length < 2) {
      setNameError('Dein Name braucht mindestens 2 Zeichen.');
      return;
    }
    setNameBusy(true);
    setNameError('');
    const result = await updateName(clean);
    setNameBusy(false);
    if (!result.ok) setNameError(result.error ?? 'Dein Name konnte nicht gespeichert werden.');
  };

  const equip = async (item: ShopItem) => {
    setEquipBusy(item.id);
    const result = await api<{ player: typeof player }>('/api/shop/equip', {
      method: 'POST',
      body: { itemId: item.id },
    });
    setEquipBusy(null);
    if (!result.ok) {
      notify(result.error);
      return;
    }
    applyPlayer(result.player);
    notify(`${item.name} ist jetzt ausgerüstet. ✨`);
  };

  return (
    <div className="page profile-page">
      <AppHeader backTo="/" backLabel="Startseite" />

      <main className="shell profile-shell">
        <section className="profile-hero">
          <span className={`profile-hero-bg ${player.backgroundClass}`} aria-hidden="true" />
          <div className="profile-hero-main">
            <Avatar
              name={name}
              emoji={player.avatarEmoji}
              frameClass={player.frameClass}
              size="xl"
              ring
            />
            <div className="profile-identity">
              <span className="eyebrow">Dein Spielerprofil</span>
              <h1>{player.name}</h1>
              <p>
                <CoinIcon /> <strong>{player.coins}</strong> Coins verfügbar ·{' '}
                {player.avatarEmoji ? 'Eigenes Profilbild aktiv' : 'Initialen als Profilbild'}
              </p>
              <p className="profile-live">
                <span className="live-inline">
                  <span className="live-dot" /> Coins werden nach jedem Spiel automatisch
                  gutgeschrieben.
                </span>
              </p>
              <form className="profile-name-form" onSubmit={saveName}>
                <label className="sr-only" htmlFor="profile-name">
                  Dein Name
                </label>
                <input
                  id="profile-name"
                  className="input"
                  value={nameValue}
                  onChange={(event) => {
                    setNameValue(event.target.value);
                    setNameError('');
                  }}
                  maxLength={24}
                  disabled={nameBusy}
                />
                <button type="submit" className="btn btn-ghost btn-sm" disabled={nameBusy}>
                  {nameBusy ? 'Speichert …' : 'Name speichern'}
                </button>
              </form>
              {nameError ? <p className="field-error">{nameError}</p> : null}
            </div>
          </div>
          <div className="profile-hero-actions">
            <Link className="btn btn-primary" to="/shop">
              Zum Buzzer-Shop
            </Link>
            <button type="button" className="btn btn-ghost" onClick={signOutProfile}>
              Abmelden
            </button>
            <p className="profile-save-note">
              Deine Coins, Extras und dein Fortschritt auf einen Blick.
            </p>
          </div>
        </section>

        <section className="profile-stats" aria-label="Deine Statistik">
          <article className="profile-stat">
            <span aria-hidden="true">⭐</span>
            <strong>{player.totalPoints}</strong>
            <small>Gesamtpunkte</small>
          </article>
          <article className="profile-stat">
            <span aria-hidden="true">🏆</span>
            <strong>{player.roundsWon}</strong>
            <small>Gewonnene Buzzer-Runden</small>
          </article>
          <article className="profile-stat">
            <span aria-hidden="true">✅</span>
            <strong>{player.correctAnswers}</strong>
            <small>Richtige Antworten</small>
          </article>
          <article className="profile-stat">
            <span aria-hidden="true">🎮</span>
            <strong>{player.gamesPlayed}</strong>
            <small>Gespielte Spiele</small>
          </article>
          <article className="profile-stat">
            <CoinIcon />
            <strong>{player.coinsEarned}</strong>
            <small>Coins gesammelt</small>
          </article>
          <article className="profile-stat">
            <span aria-hidden="true">⚡</span>
            <strong>{player.avgMs === null ? '–' : formatMs(player.avgMs)}</strong>
            <small>Ø Buzzergeschwindigkeit</small>
          </article>
          <article className="profile-stat is-wide">
            <span aria-hidden="true">💨</span>
            <strong>{player.bestMs === null ? '–' : formatMs(player.bestMs)}</strong>
            <small>Beste Buzzergeschwindigkeit</small>
          </article>
        </section>

        <div className="profile-columns">
          <section className="panel profile-equipped">
            <div className="panel-head">
              <div>
                <h2>Aktuell ausgerüstet</h2>
                <p className="muted small">Diese Extras siehst du im Spiel und in deinem Profil.</p>
              </div>
            </div>
            {loadingItems ? (
              <p className="ranking-empty">Extras werden geladen …</p>
            ) : (
              <div className="equipped-grid">
                {TYPE_ORDER.map((type) => {
                  const id = equippedIds?.[type];
                  const item = items.find((entry) => entry.id === id);
                  if (!item) return null;
                  return (
                    <article key={type} className="equipped-card">
                      <ItemVisual item={item} player={player} />
                      <div>
                        <span className="mini-label">{TYPE_LABEL[type]}</span>
                        <strong>{item.name}</strong>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel profile-collection">
            <div className="panel-head">
              <div>
                <h2>Deine Sammlung</h2>
                <p className="muted small">
                  {ownedItems.length} Gegenstände · gekaufte Extras bleiben dauerhaft.
                </p>
              </div>
              <Link className="text-btn" to="/shop">
                Mehr im Shop →
              </Link>
            </div>

            <div className="profile-tabs" role="tablist" aria-label="Sammlung filtern">
              {TYPE_ORDER.map((type) => {
                const count = ownedItems.filter((item) => item.type === type).length;
                return (
                  <button
                    key={type}
                    type="button"
                    role="tab"
                    aria-selected={activeType === type}
                    className={activeType === type ? 'is-active' : ''}
                    onClick={() => setActiveType(type)}
                  >
                    {TYPE_LABEL[type]} <span>{count}</span>
                  </button>
                );
              })}
            </div>

            {loadingItems ? (
              <p className="ranking-empty">Deine Extras werden geladen …</p>
            ) : filteredItems.length === 0 ? (
              <div className="empty-state collection-empty">
                <span className="empty-emoji" aria-hidden="true">
                  🛍️
                </span>
                <h3>Hier ist noch Platz</h3>
                <p>Im Shop findest du neue Extras. Mit jedem Spiel sammelst du Coins.</p>
                <Link className="btn btn-primary btn-sm" to="/shop">
                  Zum Shop
                </Link>
              </div>
            ) : (
              <div className="collection-grid">
                {filteredItems.map((item) => {
                  const equipped = equippedIds?.[item.type] === item.id;
                  return (
                    <article
                      key={item.id}
                      className={`collection-card${equipped ? ' is-equipped' : ''}`}
                    >
                      <div className="collection-visual">
                        <ItemVisual item={item} player={player} />
                      </div>
                      <div className="collection-copy">
                        <span className="mini-label">
                          {item.price === 0 ? 'Standard' : 'Gekauft'}
                        </span>
                        <strong>{item.name}</strong>
                        <p>{item.description}</p>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${equipped ? 'btn-ghost' : 'btn-primary'}`}
                        onClick={() => void equip(item)}
                        disabled={equipped || equipBusy !== null}
                      >
                        {equipped ? 'Ausgerüstet ✓' : equipBusy === item.id ? 'Einen Moment …' : 'Ausrüsten'}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
