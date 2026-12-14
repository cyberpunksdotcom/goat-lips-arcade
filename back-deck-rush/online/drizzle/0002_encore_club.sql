CREATE TABLE `club_contests` (
	`id` text PRIMARY KEY NOT NULL,
	`closes_at` integer
);
--> statement-breakpoint
ALTER TABLE `scores` ADD `club` text;--> statement-breakpoint
ALTER TABLE `scores` ADD `club_code` text;--> statement-breakpoint
CREATE UNIQUE INDEX `scores_club_code_unique` ON `scores` (`club_code`);--> statement-breakpoint
CREATE INDEX `club_leaders` ON `scores` (`club`,`tips`,`seq`);