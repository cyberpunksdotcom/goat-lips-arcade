CREATE TABLE `announcements` (
	`score` text PRIMARY KEY NOT NULL,
	`season` text NOT NULL,
	`kind` text NOT NULL,
	`state` text DEFAULT 'queued' NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`score`) REFERENCES `scores`(`public_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `awards` (
	`season` text PRIMARY KEY NOT NULL,
	`score` text NOT NULL,
	`goal` integer NOT NULL,
	`prize` text NOT NULL,
	FOREIGN KEY (`score`) REFERENCES `scores`(`public_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `awards_score_unique` ON `awards` (`score`);--> statement-breakpoint
CREATE TABLE `players` (
	`id` text PRIMARY KEY NOT NULL,
	`season` text NOT NULL,
	`contact` text NOT NULL,
	`created` integer NOT NULL,
	`notice` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `by_registration` ON `players` (`season`,`created`);--> statement-breakpoint
CREATE TABLE `scores` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`public_id` text NOT NULL,
	`run_id` text NOT NULL,
	`season` text NOT NULL,
	`player` text,
	`nickname` text NOT NULL,
	`level` integer NOT NULL,
	`tips` integer NOT NULL,
	`served` integer NOT NULL,
	`streak` integer NOT NULL,
	`place` integer NOT NULL,
	`distinction` text NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`player`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `scores_public_id_unique` ON `scores` (`public_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `scores_run_id_unique` ON `scores` (`run_id`);--> statement-breakpoint
CREATE INDEX `leaders` ON `scores` (`season`,`level`,`tips`,`seq`);--> statement-breakpoint
CREATE INDEX `by_player` ON `scores` (`player`,`season`);