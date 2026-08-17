CREATE TABLE `researchJobs` (
	`id` varchar(48) NOT NULL,
	`ticker` varchar(16) NOT NULL,
	`companyName` varchar(255),
	`task` text NOT NULL,
	`status` enum('queued','running','succeeded','failed') NOT NULL DEFAULT 'queued',
	`sessionId` varchar(64) NOT NULL,
	`reportMarkdown` text,
	`reportSummary` text,
	`citations` json,
	`financials` json,
	`scorecard` json,
	`reportUrl` varchar(1024),
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `researchJobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `researchTraceEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` varchar(48) NOT NULL,
	`sequence` int NOT NULL,
	`kind` enum('thought','tool','observation','synthesis','error') NOT NULL,
	`label` varchar(255) NOT NULL,
	`detail` text NOT NULL,
	`payload` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `researchTraceEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('admin','user') NOT NULL DEFAULT 'user';