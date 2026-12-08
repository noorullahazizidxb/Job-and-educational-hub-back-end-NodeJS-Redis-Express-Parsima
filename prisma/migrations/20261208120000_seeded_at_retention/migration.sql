-- AlterTable
ALTER TABLE `Job` ADD COLUMN `seededAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Service` ADD COLUMN `seededAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `Job_seededAt_idx` ON `Job`(`seededAt`);

-- CreateIndex
CREATE INDEX `Service_seededAt_idx` ON `Service`(`seededAt`);
