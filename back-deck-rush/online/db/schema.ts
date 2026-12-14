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
  club: text('club'),
  clubCode: text('club_code').unique(),
  created: integer('created').notNull()
}, t => [index('leaders').on(t.season, t.level, t.tips, t.seq),index('by_player').on(t.player, t.season),
  index('club_leaders').on(t.club, t.tips, t.seq)])

// No row means open-ended. Only the owner can set a future cutoff.
export const clubContests = sqliteTable('club_contests', {
  id: text('id').primaryKey(),
  closesAt: integer('closes_at')
})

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

// A keyed digest prevents repeat thank-yous across registrations. Contact
// details remain solely in the encrypted player record.
export const thankYous = sqliteTable('thank_yous', {
  recipient: text('recipient').primaryKey(),
  score: text('score').unique().notNull().references(() => scores.id),
  created: integer('created').notNull(),
  state: text('state').notNull().default('sending')
})

// Separate delivery states for the staff alert and the player's score email.
export const signupAlerts = sqliteTable('signup_alerts', {
  player: text('player').primaryKey().references(() => players.id, {onDelete:'cascade'}),
  created: integer('created').notNull(),
  state: text('state').notNull().default('sending')
})

// One handoff per paid order. No buyer, delivery address or card data here.
export const shopHandoffs = sqliteTable('shop_handoffs', {
  reference: text('reference').primaryKey(),
  created: integer('created').notNull(),
  state: text('state').notNull().default('submitting')
})
