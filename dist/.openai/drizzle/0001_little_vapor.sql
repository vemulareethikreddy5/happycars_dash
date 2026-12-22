CREATE TABLE `fleet_video_uploads` (
	`space` text NOT NULL,
	`token` text NOT NULL,
	`upload_id` text NOT NULL,
	`manifest` text NOT NULL,
	`parts` text NOT NULL,
	`started` integer NOT NULL,
	PRIMARY KEY(`space`, `token`)
);
