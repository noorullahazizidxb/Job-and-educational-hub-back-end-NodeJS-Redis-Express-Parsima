-- AlterTable
ALTER TABLE "Job" ADD COLUMN "seededAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Service" ADD COLUMN "seededAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Job_seededAt_idx" ON "Job"("seededAt");

-- CreateIndex
CREATE INDEX "Service_seededAt_idx" ON "Service"("seededAt");
