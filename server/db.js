import crypto from 'node:crypto';
import { getDatabase } from '@netlify/database';
import {
  DEFAULT_EQUIP,
  FREE_ITEM_IDS,
  ITEM_BY_ID,
  ITEM_TYPE_TO_EQUIP,
} from './shop.js';

/**
 * Player profiles, coins and purchases live in Netlify Database (Postgres).
 * The schema is defined in db/schema.ts and applied by migrations at deploy time.
 */
let database = null;
const pool = () => {
  if (!database) database = getDatabase();
  return database.pool;
};

const query = async (text, params = []) => (await pool().query(text, params)).rows;
const queryOne = async (text, params = []) => (await query(text, params))[0] ?? null;

/** Run fn(client) inside one transaction. */
async function transaction(fn) {
  const client = await pool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Every server instance gets its own id, so live games are not settled twice. */
export const INSTANCE_ID = crypto.randomUUID();

const nameKey = (name) =>
  String(name).trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');

const isUniqueViolation = (error) => error?.code === '23505';

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const scrypt = (password, salt) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(String(password), String(salt), 64, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

const hashPassword = async (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt)).toString('hex');
  return { hash, salt };
};

const verifyPassword = async (row, password) => {
  if (!row?.password_hash || !row?.password_salt) return false;
  try {
    const stored = Buffer.from(String(row.password_hash), 'hex');
    const actual = await scrypt(password, row.password_salt);
    return stored.length === actual.length && crypto.timingSafeEqual(stored, actual);
  } catch {
    return false;
  }
};

const now = () => Date.now();
const toNumber = (value) => (value === null || value === undefined ? null : Number(value));

async function ownedSet(playerId) {
  const owned = new Set(FREE_ITEM_IDS);
  const rows = await query('SELECT item_id FROM owned_items WHERE player_id = $1', [playerId]);
  for (const row of rows) owned.add(row.item_id);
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
export async function publicPlayer(row) {
  if (!row) return null;
  const equipped = equipmentForRow(row);
  const avatarItem = ITEM_BY_ID.get(equipped.avatar);
  const frameItem = ITEM_BY_ID.get(equipped.frame);
  const skinItem = ITEM_BY_ID.get(equipped.skin);
  const backgroundItem = ITEM_BY_ID.get(equipped.background);
  const effectItem = ITEM_BY_ID.get(equipped.effect);
  const owned = await ownedSet(row.id);
  const buzzCount = Number(row.buzz_count);
  const totalBuzzMs = Number(row.total_buzz_ms);

  return {
    id: row.id,
    name: row.name,
    hasPassword: Boolean(row.password_hash),
    coins: Number(row.coins),
    coinsEarned: Number(row.coins_earned),
    totalPoints: Number(row.total_points),
    gamesPlayed: Number(row.games_played),
    roundsWon: Number(row.rounds_won),
    correctAnswers: Number(row.correct_answers),
    buzzCount,
    avgMs: buzzCount > 0 ? Math.round(totalBuzzMs / buzzCount) : null,
    bestMs: toNumber(row.best_buzz_ms),
    equipped,
    owned: [...owned],
    avatarEmoji: equipped.avatar === 'avatar-initials' ? null : avatarItem?.emoji ?? null,
    skinClass: skinItem?.cssClass ?? 'skin-classic',
    backgroundClass: backgroundItem?.cssClass ?? 'bg-classic',
    effectClass: effectItem?.cssClass ?? 'effect-classic',
    frameClass: frameItem?.cssClass ?? 'frame-classic',
    createdAt: toNumber(row.created_at),
  };
}

const selectById = (id) => queryOne('SELECT * FROM players WHERE id = $1', [String(id)]);
const selectByNameKey = (key) => queryOne('SELECT * FROM players WHERE name_key = $1', [key]);

export async function getPlayerById(id) {
  return publicPlayer(await selectById(id));
}

export async function getPlayerByToken(token) {
  const value = String(token ?? '');
  if (value.length < 20 || value.length > 200) return null;
  const row = await queryOne('SELECT * FROM players WHERE token_hash = $1', [hashToken(value)]);
  return publicPlayer(row);
}

export async function createPlayer(name, password) {
  const key = nameKey(name);
  if (password.length < 4) return { ok: false, reason: 'weak-password' };
  if (await selectByNameKey(key)) return { ok: false, reason: 'name-taken' };

  const token = crypto.randomBytes(32).toString('base64url');
  const id = crypto.randomUUID();
  const createdAt = now();
  const { hash, salt } = await hashPassword(password);

  try {
    await query(
      `INSERT INTO players (
        id, token_hash, name, name_key, password_hash, password_salt,
        equipped_skin, equipped_avatar, equipped_background, equipped_effect, equipped_frame,
        created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
      [
        id,
        hashToken(token),
        name,
        key,
        hash,
        salt,
        DEFAULT_EQUIP.skin,
        DEFAULT_EQUIP.avatar,
        DEFAULT_EQUIP.background,
        DEFAULT_EQUIP.effect,
        DEFAULT_EQUIP.frame,
        createdAt,
      ],
    );
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'name-taken' };
    throw error;
  }
  return { ok: true, token, player: await getPlayerById(id) };
}

export async function loginPlayer(name, password) {
  const row = await selectByNameKey(nameKey(name));
  if (!row || !(await verifyPassword(row, password))) return { ok: false };

  const token = crypto.randomBytes(32).toString('base64url');
  await query('UPDATE players SET token_hash = $1, updated_at = $2 WHERE id = $3', [
    hashToken(token),
    now(),
    row.id,
  ]);
  return { ok: true, token, player: await getPlayerById(row.id) };
}

export async function setPlayerPassword(id, password) {
  const row = await selectById(id);
  if (!row) return { ok: false, reason: 'missing' };
  if (row.password_hash) return { ok: false, reason: 'already-set' };

  const { hash, salt } = await hashPassword(password);
  const updated = await query(
    `UPDATE players SET password_hash = $1, password_salt = $2, updated_at = $3
     WHERE id = $4 AND password_hash IS NULL RETURNING id`,
    [hash, salt, now(), id],
  );
  if (updated.length === 0) return { ok: false, reason: 'already-set' };
  return { ok: true, player: await getPlayerById(id) };
}

export async function renamePlayer(id, name) {
  const key = nameKey(name);
  const existing = await selectByNameKey(key);
  if (existing && existing.id !== id) return { ok: false, reason: 'name-taken' };

  try {
    await query('UPDATE players SET name = $1, name_key = $2, updated_at = $3 WHERE id = $4', [
      name,
      key,
      now(),
      id,
    ]);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'name-taken' };
    throw error;
  }
  return { ok: true, player: await getPlayerById(id) };
}

export async function ownsItem(playerId, itemId) {
  if (FREE_ITEM_IDS.includes(itemId)) return true;
  const row = await queryOne(
    'SELECT 1 AS owned FROM owned_items WHERE player_id = $1 AND item_id = $2',
    [playerId, itemId],
  );
  return Boolean(row);
}

export async function buyItem(playerId, item) {
  if (!item || item.price <= 0) {
    return { ok: false, error: 'Dieser Gegenstand kann nicht gekauft werden.' };
  }
  if (await ownsItem(playerId, item.id)) {
    return { ok: false, error: 'Diesen Gegenstand besitzt du schon.' };
  }

  try {
    const result = await transaction(async (client) => {
      // Lock the player row so two quick clicks cannot spend the same coins twice.
      const { rows } = await client.query('SELECT coins FROM players WHERE id = $1 FOR UPDATE', [
        playerId,
      ]);
      const row = rows[0];
      if (!row) throw new Error('player-missing');
      const coins = Number(row.coins);
      if (coins < item.price) {
        return { ok: false, error: `Dir fehlen noch ${item.price - coins} Buzzer-Coins.` };
      }
      const inserted = await client.query(
        `INSERT INTO owned_items (player_id, item_id, acquired_at) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING RETURNING item_id`,
        [playerId, item.id, now()],
      );
      if (inserted.rows.length === 0) {
        return { ok: false, error: 'Diesen Gegenstand besitzt du schon.' };
      }
      await client.query(
        'UPDATE players SET coins = coins - $1, updated_at = $2 WHERE id = $3',
        [item.price, now(), playerId],
      );
      return { ok: true };
    });
    if (!result.ok) return result;
    return { ok: true, player: await getPlayerById(playerId) };
  } catch (error) {
    console.error('Kauf fehlgeschlagen:', error);
    return { ok: false, error: 'Der Kauf konnte nicht gespeichert werden.' };
  }
}

const EQUIP_COLUMNS = new Set([
  'equipped_skin',
  'equipped_avatar',
  'equipped_background',
  'equipped_effect',
  'equipped_frame',
]);

export async function equipItem(playerId, item) {
  if (!item) return { ok: false, error: 'Diesen Gegenstand gibt es nicht.' };
  if (!(await ownsItem(playerId, item.id))) {
    return { ok: false, error: 'Diesen Gegenstand musst du zuerst kaufen.' };
  }
  const column = ITEM_TYPE_TO_EQUIP[item.type];
  if (!column || !EQUIP_COLUMNS.has(column)) {
    return { ok: false, error: 'Diesen Gegenstand kann man nicht ausrüsten.' };
  }
  try {
    await query(`UPDATE players SET ${column} = $1, updated_at = $2 WHERE id = $3`, [
      item.id,
      now(),
      playerId,
    ]);
    return { ok: true, player: await getPlayerById(playerId) };
  } catch (error) {
    console.error('Ausrüsten fehlgeschlagen:', error);
    return { ok: false, error: 'Der Gegenstand konnte nicht ausgerüstet werden.' };
  }
}

/** Remember the participants so a server stop can still pay participation coins. */
export async function startPendingGame(code, players) {
  const payload = JSON.stringify(
    (Array.isArray(players) ? players : [])
      .map((player) => ({
        id: String(player?.id ?? ''),
        name: String(player?.name ?? '').slice(0, 64),
        joinedAt: Number(player?.joinedAt) || now(),
      }))
      .filter((player) => player.id),
  );
  const at = now();
  await query(
    `INSERT INTO pending_games (code, started_at, players_json, instance_id, seen_at)
     VALUES ($1, $2, $3, $4, $2)
     ON CONFLICT (code) DO UPDATE SET
       started_at = EXCLUDED.started_at,
       players_json = EXCLUDED.players_json,
       instance_id = EXCLUDED.instance_id,
       seen_at = EXCLUDED.seen_at`,
    [String(code), at, payload, INSTANCE_ID],
  );
}

/** Mark this instance's running games as still alive. */
export async function touchPendingGames(codes) {
  if (!codes.length) return;
  await query(
    'UPDATE pending_games SET seen_at = $1 WHERE instance_id = $2 AND code = ANY($3::text[])',
    [now(), INSTANCE_ID, codes],
  );
}

export async function clearPendingGame(code) {
  await query('DELETE FROM pending_games WHERE code = $1', [String(code)]);
}

/**
 * Persist one finished game per player in a single transaction.
 * results are calculated only on the server and passed in by the room logic.
 * When pendingCode is set, the pending participation record is deleted in the
 * same transaction. This prevents double payouts after a server stop.
 */
export async function saveGameResults(resultRows, pendingCode = null) {
  await transaction(async (client) => {
    for (const row of resultRows) {
      if (!row.playerId) continue;
      await client.query(
        `UPDATE players SET
          coins = coins + $2,
          coins_earned = coins_earned + $2,
          total_points = total_points + $3,
          games_played = games_played + 1,
          rounds_won = rounds_won + $4,
          correct_answers = correct_answers + $5,
          buzz_count = buzz_count + $6,
          total_buzz_ms = total_buzz_ms + $7,
          best_buzz_ms = CASE
            WHEN $8::integer IS NULL THEN best_buzz_ms
            WHEN best_buzz_ms IS NULL OR $8::integer < best_buzz_ms THEN $8::integer
            ELSE best_buzz_ms
          END,
          updated_at = $9
        WHERE id = $1`,
        [
          row.playerId,
          row.coinsEarned,
          row.score,
          row.roundsWon,
          row.correctAnswers,
          row.buzzCount,
          row.totalBuzzMs,
          row.bestMs,
          now(),
        ],
      );
    }
    if (pendingCode) {
      await client.query('DELETE FROM pending_games WHERE code = $1', [String(pendingCode)]);
    }
  });
}

/** A game whose instance has not reported for this long is treated as interrupted. */
const PENDING_STALE_MS = 30 * 60 * 1000;

/** Pay participation coins for games whose server instance stopped without ending them. */
export async function settlePendingGames() {
  let rows = [];
  try {
    rows = await query(
      `SELECT code, players_json FROM pending_games
       WHERE instance_id <> $1 AND seen_at < $2`,
      [INSTANCE_ID, now() - PENDING_STALE_MS],
    );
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
      .map((player) => ({
        playerId: player.id,
        score: 0,
        correctAnswers: 0,
        roundsWon: 0,
        buzzCount: 0,
        totalBuzzMs: 0,
        bestMs: null,
        coinsEarned: 20,
      }));

    try {
      // Claim the record first, so two instances never pay the same game.
      const claimed = await transaction(async (client) => {
        const deleted = await client.query(
          'DELETE FROM pending_games WHERE code = $1 AND seen_at < $2 RETURNING code',
          [pending.code, now() - PENDING_STALE_MS],
        );
        if (deleted.rows.length === 0) return false;
        for (const row of results) {
          await client.query(
            `UPDATE players SET coins = coins + $2, coins_earned = coins_earned + $2,
               games_played = games_played + 1, updated_at = $3 WHERE id = $1`,
            [row.playerId, row.coinsEarned, now()],
          );
        }
        return true;
      });
      if (claimed && results.length > 0) {
        console.log(
          `Offenes Spiel ${pending.code}: 20 Teilnahme-Coins für ${results.length} Profile gespeichert.`,
        );
      }
    } catch (error) {
      console.error(`Offenes Spiel ${pending.code} konnte nicht abgerechnet werden:`, error.message);
    }
  }
}

export async function closeDatabase() {
  if (!database) return;
  const current = database;
  database = null;
  try {
    await current.pool.end();
  } catch {
    /* already closed */
  }
}
