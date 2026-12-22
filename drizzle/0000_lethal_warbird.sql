CREATE TABLE `fleet_commands` (
	`space` text NOT NULL,
	`token` text NOT NULL,
	`result` text NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`space`, `token`)
);
--> statement-breakpoint
CREATE TABLE `fleet_records` (
	`space` text NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`space`, `kind`, `id`)
);
--> statement-breakpoint
CREATE TABLE `fleet_staff` (
	`email` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`role` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fleet_staff_user_id_unique` ON `fleet_staff` (`user_id`);--> statement-breakpoint
CREATE TABLE `fleet_spaces` (
	`id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL
);
