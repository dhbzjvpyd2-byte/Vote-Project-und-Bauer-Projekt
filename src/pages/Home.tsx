import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import CoinIcon from '../components/CoinIcon';
import { useApp } from '../lib/AppContext';

export default function Home() {
  const { player, name } = useApp();

  return (
    <div className="page home-page">
      <AppHeader />

      <main className="shell">
        <section className="hero">
          <div className="hero-text">
            <span className="eyebrow">Schnell buzzern. Richtig antworten. Punkte sammeln.</span>
            <h1>
              Spiele mit deiner <span className="text-gradient">Klasse!</span>
            </h1>
            <p className="hero-sub">
              Tritt einem Raum bei, beantworte Fragen und sei schneller als deine Mitschüler!
            </p>
            <div className="hero-cta">
              <Link className="btn btn-primary btn-xl" to="/beitreten">
                Raum beitreten <span aria-hidden="true">→</span>
              </Link>
              <Link className="btn btn-ghost btn-xl" to="/erstellen">
                Raum erstellen
              </Link>
            </div>
            <div className="hero-badges">
              <span className="pill">⚡ In Echtzeit</span>
              <span className="pill">
                <CoinIcon /> 20 Coins pro Spiel
              </span>
              <span className="pill">📱 Auf jedem Gerät</span>
            </div>
          </div>

          <div className="hero-art" aria-hidden="true">
            <span className="arena-glow" />
            <span className="arena-orbit arena-orbit-one" />
            <span className="arena-orbit arena-orbit-two" />
            <div className="arena-card">
              <div className="arena-top">
                <span className="live-chip is-live">
                  <span className="live-dot" /> Live
                </span>
                <span className="arena-round">Frage 1 / 5</span>
              </div>
              <p className="arena-question">Wie heißt die Hauptstadt von Frankreich?</p>
              <div className="arena-buzzer">
                <span className="arena-buzzer-ring" />
                <span className="arena-buzzer-label">BUZZ</span>
                <span className="arena-buzzer-hand">👆</span>
              </div>
              <div className="arena-meta">
                <span>⚡ 0,42 s</span>
                <span>+100 Speed-Punkte</span>
              </div>
            </div>
            <div className="arena-float arena-float-coins">
              <CoinIcon /> <strong>+20</strong> <span>Coins</span>
            </div>
            <div className="arena-float arena-float-winner">
              🏆 <strong>Lena</strong> <span>war zuerst!</span>
            </div>
            <div className="arena-float arena-float-streak">🔥 3er Serie</div>
          </div>
        </section>

        {player ? (
          <section className="profile-strip">
            <Avatar
              name={name}
              emoji={player.avatarEmoji}
              frameClass={player.frameClass}
              size="lg"
              ring
            />
            <div className="profile-strip-copy">
              <span className="mini-label">Dein Profil</span>
              <h2>Hallo, {name}!</h2>
              <p>
                Deine Punkte, Coins und Extras auf einen Blick.{' '}
                <span className="live-inline">
                  <span className="live-dot" /> wird automatisch aktualisiert
                </span>
              </p>
            </div>
            <div className="profile-strip-stats">
              <span>
                <strong>{player.coins}</strong>
                <small>
                  <CoinIcon /> Coins
                </small>
              </span>
              <span>
                <strong>{player.totalPoints}</strong>
                <small>⭐ Punkte</small>
              </span>
              <span>
                <strong>{player.gamesPlayed}</strong>
                <small>🎮 Spiele</small>
              </span>
            </div>
            <div className="profile-strip-actions">
              <Link className="btn btn-ghost btn-sm" to="/profil">
                Mein Profil
              </Link>
              <Link className="btn btn-primary btn-sm" to="/shop">
                🛍️ Zum Shop
              </Link>
            </div>
          </section>
        ) : null}

        <section className="choice-grid" aria-label="Auswahl">
          <Link to="/erstellen" className="choice-card">
            <span className="choice-icon" aria-hidden="true">
              🏫
            </span>
            <span className="choice-body">
              <span className="choice-label">Für Lehrkräfte</span>
              <h2>Raum erstellen</h2>
              <p>Stelle eine Frage, gib den Buzzer frei und küre den schnellsten Finger.</p>
            </span>
            <span className="choice-cta">
              Raum erstellen <span aria-hidden="true">→</span>
            </span>
          </Link>

          <Link to="/beitreten" className="choice-card choice-student">
            <span className="choice-icon" aria-hidden="true">
              🎮
            </span>
            <span className="choice-body">
              <span className="choice-label">Für Kinder</span>
              <h2>Raum beitreten</h2>
              <p>Gib den Code deiner Lehrkraft ein und sammle Speed-Punkte und Coins.</p>
            </span>
            <span className="choice-cta">
              Jetzt mitspielen <span aria-hidden="true">→</span>
            </span>
          </Link>
        </section>

        <section className="reward-banner" aria-labelledby="reward-title">
          <div className="reward-coin" aria-hidden="true">
            <CoinIcon />
          </div>
          <div className="reward-copy">
            <span className="eyebrow">Belohnungen</span>
            <h2 id="reward-title">Sammle Buzzer-Coins für deinen eigenen Shop.</h2>
            <p>
              Jede Teilnahme und jede gute Leistung bringt Coins. Damit kaufst du dir neue Buzzer-
              Skins, Avatare, Hintergründe, Effekte und Rahmen.
            </p>
          </div>
          <Link className="btn btn-primary" to="/shop">
            Shop öffnen →
          </Link>
        </section>

        <section className="how" aria-labelledby="how-title">
          <div className="section-head">
            <h2 id="how-title">So funktioniert es</h2>
            <p>In drei Schritten zur ersten Buzzer-Runde.</p>
          </div>
          <div className="how-grid">
            <article className="how-card">
              <span className="how-num">1</span>
              <span className="how-emoji" aria-hidden="true">
                🏫
              </span>
              <h3>Raum erstellen</h3>
              <p>Die Lehrkraft wählt einen Spielnamen und bekommt einen gut merkbaren Code.</p>
            </article>
            <article className="how-card">
              <span className="how-num">2</span>
              <span className="how-emoji" aria-hidden="true">
                🎮
              </span>
              <h3>Code eingeben</h3>
              <p>Alle Kinder tippen den Code ein und warten im Warteraum auf den Start.</p>
            </article>
            <article className="how-card">
              <span className="how-num">3</span>
              <span className="how-emoji" aria-hidden="true">
                ⚡
              </span>
              <h3>Buzzer drücken</h3>
              <p>
                Wer zuerst buzzert, darf antworten. Jede gemessene Zeit bringt Speed-Punkte.
              </p>
            </article>
          </div>
        </section>

        <footer className="site-footer">
          <span>SchulBuzzer</span>
          <span aria-hidden="true">·</span>
          <span>Für den Unterricht gemacht</span>
          <span aria-hidden="true">·</span>
        </footer>
      </main>
    </div>
  );
}
