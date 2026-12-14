import { bigint, index, integer, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';

/** Player profiles. Times are stored as milliseconds since 1970 (Date.now()). */
export const players = pgTable(
  'players',
  {
    id: text().primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    name: text().notNull(),
    nameKey: text('name_key').notNull(),
    passwordHash: text('password_hash'),
    passwordSalt: text('password_salt'),
    coins: integer().notNull().default(0),
    coinsEarned: integer('coins_earned').notNull().default(0),
    totalPoints: integer('total_points').notNull().default(0),
    gamesPlayed: integer('games_played').notNull().default(0),
    roundsWon: integer('rounds_won').notNull().default(0),
    correctAnswers: integer('correct_answers').notNull().default(0),
    buzzCount: integer('buzz_count').notNull().default(0),
    totalBuzzMs: bigint('total_buzz_ms', { mode: 'number' }).notNull().default(0),
    bestBuzzMs: integer('best_buzz_ms'),
    equippedSkin: text('equipped_skin').notNull().default('skin-classic'),
    equippedAvatar: text('equipped_avatar').notNull().default('avatar-initials'),
    equippedBackground: text('equipped_background').notNull().default('bg-classic'),
    equippedEffect: text('equipped_effect').notNull().default('effect-classic'),
    equippedFrame: text('equipped_frame').notNull().default('frame-classic'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [uniqueIndex('players_name_key_unique').on(table.nameKey)],
);

export const ownedItems = pgTable(
  'owned_items',
  {
    playerId: text('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    acquiredAt: bigint('acquired_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.playerId, table.itemId] }),
    index('owned_items_player').on(table.playerId),
  ],
);

/**
 * Games that are running right now. If a server instance stops without ending
 * its games, another instance pays the participation coins later.
 */
export const pendingGames = pgTable('pending_games', {
  code: text().primaryKey(),
  startedAt: bigint('started_at', { mode: 'number' }).notNull(),
  playersJson: text('players_json').notNull(),
  instanceId: text('instance_id').notNull().default(''),
  seenAt: bigint('seen_at', { mode: 'number' }).notNull().default(0),
});
