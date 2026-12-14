import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import {
  DEFAULT_EQUIP,
  FREE_ITEM_IDS,
  ITEM_BY_ID,
  ITEM_TYPE_TO_EQUIP,
} from './shop.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'schulbuzzer.db');
const DB_PATH = process.env.DB_PATH || DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    password_hash TEXT,
    password_salt TEXT,
    coins INTEGER NOT NULL DEFAULT 0,
    coins_earned INTEGER NOT NULL DEFAULT 0,
    total_points INTEGER NOT NULL DEFAULT 0,
    games_played INTEGER NOT NULL DEFAULT 0,
    rounds_won INTEGER NOT NULL DEFAULT 0,
    correct_answers INTEGER NOT NULL DEFAULT 0,
    buzz_count INTEGER NOT NULL DEFAULT 0,
    total_buzz_ms INTEGER NOT NULL DEFAULT 0,
    best_buzz_ms INTEGER,
    equipped_skin TEXT NOT NULL DEFAULT 'skin-classic',
    equipped_avatar TEXT NOT NULL DEFAULT 'avatar-initials',
    equipped_background TEXT NOT NULL DEFAULT 'bg-classic',
    equipped_effect TEXT NOT NULL DEFAULT 'effect-classic',
    equipped_frame TEXT NOT NULL DEFAULT 'frame-classic',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS owned_items (
    player_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    acquired_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, item_id),
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS owned_items_player ON owned_items(player_id);

  CREATE TABLE IF NOT EXISTS pending_games (
    code TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    players_json TEXT NOT NULL
  );
`);

const nameKey = (name) =>
  String(name).trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');

const playerColumns = new Set(
  db.prepare('PRAGMA table_info(players)').all().map((column) => column.name),
);
if (!playerColumns.has('name_key')) db.exec('ALTER TABLE players ADD COLUMN name_key TEXT');
if (!playerColumns.has('password_hash')) db.exec('ALTER TABLE players ADD COLUMN password_hash TEXT');
if (!playerColumns.has('password_salt')) db.exec('ALTER TABLE players ADD COLUMN password_salt TEXT');

// Rebuild name keys with the same normalization that create, login and rename use.
// Drop the index first: an older key can collide while it is being corrected.
db.exec('DROP INDEX IF EXISTS players_name_key_unique');

const backfillNameKeys = db.transaction(() => {
  const rows = db.prepare('SELECT id, name, name_key FROM players').all();
  const update = db.prepare('UPDATE players SET name_key = ? WHERE id = ?');
  for (const row of rows) {
    const key = nameKey(row.name);
    if (row.name_key !== key) update.run(key, row.id);
  }
});
backfillNameKeys();

const duplicateNameKeys = db
  .prepare(
    `SELECT name_key FROM players
     WHERE name_key IS NOT NULL AND name_key != ''
     GROUP BY name_key HAVING COUNT(*) > 1`,
  )
  .all();

if (duplicateNameKeys.length > 0) {
  const resolveDuplicates = db.transaction(() => {
    for (const entry of duplicateNameKeys) {
      const group = db
        .prepare(
          `SELECT id, name FROM players WHERE name_key = ?
           ORDER BY (coins + total_points + games_played * 10 + correct_answers + rounds_won) DESC,
                    created_at ASC, id ASC`,
        )
        .all(entry.name_key);
      for (const row of group.slice(1)) {
        const base = String(row.name).trim().replace(/\s+/g, ' ').slice(0, 24) || 'Spieler';
        let suffix = 2;
        let nextName = '';
        let nextKey = '';
        do {
          const label = ` (${suffix})`;
          nextName = `${base.slice(0, 24 - label.length).trim()}${label}`;
          nextKey = nameKey(nextName);
          suffix += 1;
        } while (db.prepare('SELECT 1 FROM players WHERE name_key = ?').get(nextKey));
        db.prepare('UPDATE players SET name = ?, name_key = ?, updated_at = ? WHERE id = ?').run(
          nextName,
          nextKey,
          Date.now(),
          row.id,
        );
        console.warn(`Doppelter Name "${row.name}" wurde zu "${nextName}" umbenannt.`);
      }
    }
  });
  resolveDuplicates();
}

try {
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS players_name_key_unique ON players(name_key)');
} catch (error) {
  console.error('FEHLER: Spielernamen konnten nicht eindeutig gespeichert werden.', error.message);
}

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { hash, salt };
};

const verifyPassword = (row, password) => {
  if (!row?.password_hash || !row?.password_salt) return false;
  try {
    const stored = Buffer.from(String(row.password_hash), 'hex');
    const actual = crypto.scryptSync(String(password), String(row.password_salt), 64);
    return stored.length === actual.length && crypto.timingSafeEqual(stored, actual);
  } catch {
    return false;
  }
};

const now = () => Date.now();

const insertPlayer = db.prepare(`
  INSERT INTO players (
    id, token_hash, name, name_key, password_hash, password_salt, coins, coins_earned, total_points, games_played,
    rounds_won, correct_answers, buzz_count, total_buzz_ms, best_buzz_ms,
    equipped_skin, equipped_avatar, equipped_background, equipped_effect, equipped_frame,
    created_at, updated_at
  ) VALUES (
    @id, @tokenHash, @name, @nameKey, @passwordHash, @passwordSalt, 0, 0, 0, 0, 0, 0, 0, 0, NULL,
    @skin, @avatar, @background, @effect, @frame, @createdAt, @createdAt
  )
`);

const selectByToken = db.prepare('SELECT * FROM players WHERE token_hash = ?');
const selectById = db.prepare('SELECT * FROM players WHERE id = ?');
const selectByNameKey = db.prepare('SELECT * FROM players WHERE name_key = ?');
const selectOwned = db.prepare('SELECT item_id FROM owned_items WHERE player_id = ?');
const insertOwned = db.prepare(
  'INSERT OR IGNORE INTO owned_items (player_id, item_id, acquired_at) VALUES (?, ?, ?)',
);
const addCoins = db.prepare(
  'UPDATE players SET coins = coins - ?, updated_at = ? WHERE id = ? AND coins >= ?',
);
const updateNameStmt = db.prepare(
  'UPDATE players SET name = ?, name_key = ?, updated_at = ? WHERE id = ?',
);
const updateTokenStmt = db.prepare(
  'UPDATE players SET token_hash = ?, updated_at = ? WHERE id = ?',
);
const setPasswordStmt = db.prepare(
  'UPDATE players SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?',
);

function ownedSet(playerId) {
  const owned = new Set(FREE_ITEM_IDS);
  for (const row of selectOwned.all(playerId)) owned.add(row.item_id);
  return owned;
}

function equipmentForRow(row) {
  const value = (column, fallback) => {
    const item = ITEM_BY_ID.get(row[column]);
    return item ? item.id : fallback;
  };
  return {
    skin: value('equipped_skin', DEFAULT_EQUIP.skin),
    avatar: value('equipped_avatar', DEFAULT_EQUIP.avatar),
    background: value('equipped_background', DEFAULT_EQUIP.background),
    effect: value('equipped_effect', DEFAULT_EQUIP.effect),
    frame: value('equipped_frame', DEFAULT_EQUIP.frame),
  };
}

/** Turn a database row into the only player shape that leaves the server. */
export function publicPlayer(row) {
  if (!row) return null;
  const equipped = equipmentForRow(row);
  const avatarItem = ITEM_BY_ID.get(equipped.avatar);
  const frameItem = ITEM_BY_ID.get(equipped.frame);
  const skinItem = ITEM_BY_ID.get(equipped.skin);
  const backgroundItem = ITEM_BY_ID.get(equipped.background);
  const effectItem = ITEM_BY_ID.get(equipped.effect);
  const owned = ownedSet(row.id);

  return {
    id: row.id,
    name: row.name,
    hasPassword: Boolean(row.password_hash),
    coins: row.coins,
    coinsEarned: row.coins_earned,
    totalPoints: row.total_points,
    gamesPlayed: row.games_played,
    roundsWon: row.rounds_won,
    correctAnswers: row.correct_answers,
    buzzCount: row.buzz_count,
    avgMs: row.buzz_count > 0 ? Math.round(row.total_buzz_ms / row.buzz_count) : null,
    bestMs: row.best_buzz_ms ?? null,
    equipped,
    owned: [...owned],
    avatarEmoji: equipped.avatar === 'avatar-initials' ? null : avatarItem?.emoji ?? null,
    skinClass: skinItem?.cssClass ?? 'skin-classic',
    backgroundClass: backgroundItem?.cssClass ?? 'bg-classic',
    effectClass: effectItem?.cssClass ?? 'effect-classic',
    frameClass: frameItem?.cssClass ?? 'frame-classic',
    createdAt: row.created_at,
  };
}

export function getPlayerById(id) {
  return publicPlayer(selectById.get(String(id)));
}

export function getPlayerByToken(token) {
  const value = String(token ?? '');
  if (value.length < 20 || value.length > 200) return null;
  return publicPlayer(selectByToken.get(hashToken(value)));
}

export function createPlayer(name, password) {
  const key = nameKey(name);
  if (password.length < 4) return { ok: false, reason: 'weak-password' };
  if (selectByNameKey.get(key)) return { ok: false, reason: 'name-taken' };

  const token = crypto.randomBytes(32).toString('base64url');
  const id = crypto.randomUUID();
  const createdAt = now();
  const { hash, salt } = hashPassword(password);

  try {
    insertPlayer.run({
      id,
      tokenHash: hashToken(token),
      name,
      nameKey: key,
      passwordHash: hash,
      passwordSalt: salt,
      skin: DEFAULT_EQUIP.skin,
      avatar: DEFAULT_EQUIP.avatar,
      background: DEFAULT_EQUIP.background,
      effect: DEFAULT_EQUIP.effect,
      frame: DEFAULT_EQUIP.frame,
      createdAt,
    });
  } catch (error) {
    if (String(error.code).startsWith('SQLITE_CONSTRAINT')) {
      return { ok: false, reason: 'name-taken' };
    }
    throw error;
  }
  return { ok: true, token, player: publicPlayer(selectById.get(id)) };
}

export function loginPlayer(name, password) {
  const row = selectByNameKey.get(nameKey(name));
  if (!row || !verifyPassword(row, password)) return { ok: false };

  const token = crypto.randomBytes(32).toString('base64url');
  updateTokenStmt.run(hashToken(token), now(), row.id);
  return { ok: true, token, player: publicPlayer(selectById.get(row.id)) };
}

export function setPlayerPassword(id, password) {
  const row = selectById.get(String(id));
  if (!row) return { ok: false, reason: 'missing' };
  if (row.password_hash) return { ok: false, reason: 'already-set' };

  const { hash, salt } = hashPassword(password);
  setPasswordStmt.run(hash, salt, now(), id);
  return { ok: true, player: getPlayerById(id) };
}

export function renamePlayer(id, name) {
  const key = nameKey(name);
  const existing = selectByNameKey.get(key);
  if (existing && existing.id !== id) return { ok: false, reason: 'name-taken' };

  try {
    updateNameStmt.run(name, key, now(), id);
  } catch (error) {
    if (String(error.code).startsWith('SQLITE_CONSTRAINT')) {
      return { ok: false, reason: 'name-taken' };
    }
    throw error;
  }
  return { ok: true, player: getPlayerById(id) };
}

export function ownsItem(playerId, itemId) {
  if (FREE_ITEM_IDS.includes(itemId)) return true;
  const row = db
    .prepare('SELECT 1 FROM owned_items WHERE player_id = ? AND item_id = ?')
    .get(playerId, itemId);
  return Boolean(row);
}

export function buyItem(playerId, item) {
  if (!item || item.price <= 0) {
    return { ok: false, error: 'Dieser Gegenstand kann nicht gekauft werden.' };
  }
  if (ownsItem(playerId, item.id)) {
    return { ok: false, error: 'Diesen Gegenstand besitzt du schon.' };
  }

  const purchase = db.transaction(() => {
    const row = selectById.get(playerId);
    if (!row) throw new Error('player-missing');
    if (row.coins < item.price) {
      const missing = item.price - row.coins;
      return { ok: false, error: `Dir fehlen noch ${missing} Buzzer-Coins.` };
    }
    addCoins.run(item.price, now(), playerId, item.price);
    insertOwned.run(playerId, item.id, now());
    return { ok: true };
  });

  try {
    const result = purchase();
    if (!result.ok) return result;
    return { ok: true, player: getPlayerById(playerId) };
  } catch (error) {
    console.error('Kauf fehlgeschlagen:', error);
    return { ok: false, error: 'Der Kauf konnte nicht gespeichert werden.' };
  }
}

export function equipItem(playerId, item) {
  if (!item) return { ok: false, error: 'Diesen Gegenstand gibt es nicht.' };
  if (!ownsItem(playerId, item.id)) {
    return { ok: false, error: 'Diesen Gegenstand musst du zuerst kaufen.' };
  }
  const column = ITEM_TYPE_TO_EQUIP[item.type];
  if (!column) return { ok: false, error: 'Diesen Gegenstand kann man nicht ausrüsten.' };
  try {
    db.prepare(`UPDATE players SET ${column} = ?, updated_at = ? WHERE id = ?`).run(
      item.id,
      now(),
      playerId,
    );
    return { ok: true, player: getPlayerById(playerId) };
  } catch (error) {
    console.error('Ausrüsten fehlgeschlagen:', error);
    return { ok: false, error: 'Der Gegenstand konnte nicht ausgerüstet werden.' };
  }
}

/** Remember the participants so a server restart can still pay participation coins. */
export function startPendingGame(code, players) {
  const payload = JSON.stringify(
    (Array.isArray(players) ? players : [])
      .map((player) => ({
        id: String(player?.id ?? ''),
        name: String(player?.name ?? '').slice(0, 64),
        joinedAt: Number(player?.joinedAt) || now(),
      }))
      .filter((player) => player.id),
  );
  db.prepare(
    `INSERT INTO pending_games (code, started_at, players_json)
     VALUES (?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       started_at = excluded.started_at,
       players_json = excluded.players_json`,
  ).run(String(code), now(), payload);
}

export function clearPendingGame(code) {
  db.prepare('DELETE FROM pending_games WHERE code = ?').run(String(code));
}

/**
 * Persist one finished game per player in a single transaction.
 * results are calculated only on the server and passed in by the room logic.
 * When pendingCode is set, the pending participation record is deleted in the
 * same transaction. This prevents double payouts after a server restart.
 */
export function saveGameResults(resultRows, pendingCode = null) {
  const persist = db.transaction((rows, code) => {
    const update = db.prepare(`
      UPDATE players SET
        coins = coins + @coins,
        coins_earned = coins_earned + @coins,
        total_points = total_points + @points,
        games_played = games_played + 1,
        rounds_won = rounds_won + @roundsWon,
        correct_answers = correct_answers + @correct,
        buzz_count = buzz_count + @buzzCount,
        total_buzz_ms = total_buzz_ms + @totalMs,
        best_buzz_ms = CASE
          WHEN @bestMs IS NULL THEN best_buzz_ms
          WHEN best_buzz_ms IS NULL OR @bestMs < best_buzz_ms THEN @bestMs
          ELSE best_buzz_ms
        END,
        updated_at = @at
      WHERE id = @id
    `);
    for (const row of rows) {
      if (!row.playerId) continue;
      update.run({
        id: row.playerId,
        coins: row.coinsEarned,
        points: row.score,
        roundsWon: row.roundsWon,
        correct: row.correctAnswers,
        buzzCount: row.buzzCount,
        totalMs: row.totalBuzzMs,
        bestMs: row.bestMs,
        at: now(),
      });
    }
    if (code) db.prepare('DELETE FROM pending_games WHERE code = ?').run(String(code));
  });
  persist(resultRows, pendingCode);
}

/** After a crash, pay participation coins for games that never got a normal end. */
export function settlePendingGames() {
  let rows = [];
  try {
    rows = db.prepare('SELECT code, started_at, players_json FROM pending_games').all();
  } catch (error) {
    console.error('Offene Spiele konnten nicht gelesen werden:', error.message);
    return;
  }

  for (const pending of rows) {
    let players = [];
    try {
      players = JSON.parse(pending.players_json);
    } catch {
      players = [];
    }
    const results = (Array.isArray(players) ? players : [])
      .filter((player) => player?.id)
      .map((player, index) => ({
        playerId: player.id,
        studentId: player.id,
        name: player.name,
        score: 0,
        speedPoints: 0,
        correctAnswers: 0,
        roundsWon: 0,
        buzzCount: 0,
        totalBuzzMs: 0,
        bestMs: null,
        joinedAt: player.joinedAt,
        coinsEarned: 20,
        coinParts: { participation: 20, firstCorrect: 0, fastest: 0, second: 0 },
        rank: index + 1,
      }));

    try {
      saveGameResults(results, pending.code);
      if (results.length > 0) {
        console.log(
          `Offenes Spiel ${pending.code}: 20 Teilnahme-Coins für ${results.length} Profile gespeichert.`,
        );
      }
    } catch (error) {
      console.error(`Offenes Spiel ${pending.code} konnte nicht abgerechnet werden:`, error.message);
    }
  }
}

export function closeDatabase() {
  try {
    db.close();
  } catch {
    /* already closed */
  }
}
