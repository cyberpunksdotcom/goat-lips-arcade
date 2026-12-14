import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

// One sealed record per opt-in, separate from the display name and score.
export const players = sqliteTable('players', {
  id: text('id').primaryKey(),
  season: text('season').notNull(),
  contact: text('contact').notNull(),
  created: integer('created').notNull(),
  notice: text('notice').notNull()
}, t => [index('by_registration').on(t.season, t.created)])

export const scores = sqliteTable('scores', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  id: text('public_id').unique().notNull(),
  run: text('run_id').unique().notNull(),
  season: text('season').notNull(),
  player: text('player').references(() => players.id, {onDelete:'set null'}),
  name: text('nickname').notNull(),
  level: integer('level').notNull(),
  tips: integer('tips').notNull(),
  served: integer('served').notNull(),
  streak: integer('streak').notNull(),
  place: integer('place').notNull(),
  distinction: text('distinction').notNull(),
  created: integer('created').notNull()
}, t => [index('leaders').on(t.season, t.level, t.tips, t.seq),index('by_player').on(t.player, t.season)])

export const awards = sqliteTable('awards', {
  season: text('season').primaryKey(),
  score: text('score').unique().notNull().references(() => scores.id),
  goal: integer('goal').notNull(),
  prize: text('prize').notNull()
})

export const announcements = sqliteTable('announcements', {
  score: text('score').primaryKey().references(() => scores.id),
  season: text('season').notNull(),
  kind: text('kind').notNull(),
  state: text('state').notNull().default('queued'),
  created: integer('created').notNull()
})
