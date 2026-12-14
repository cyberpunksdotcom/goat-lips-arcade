CREATE TABLE `shop_handoffs` (
	`reference` text PRIMARY KEY NOT NULL,
	`created` integer NOT NULL,
	`state` text DEFAULT 'submitting' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `signup_alerts` (
	`player` text PRIMARY KEY NOT NULL,
	`created` integer NOT NULL,
	`state` text DEFAULT 'sending' NOT NULL,
	FOREIGN KEY (`player`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
