CREATE TABLE `thank_yous` (
	`recipient` text PRIMARY KEY NOT NULL,
	`score` text NOT NULL,
	`created` integer NOT NULL,
	`state` text DEFAULT 'sending' NOT NULL,
	FOREIGN KEY (`score`) REFERENCES `scores`(`public_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thank_yous_score_unique` ON `thank_yous` (`score`);