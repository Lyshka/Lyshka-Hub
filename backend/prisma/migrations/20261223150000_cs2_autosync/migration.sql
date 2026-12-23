-- AlterTable
ALTER TABLE "SteamProfile" ADD COLUMN "cs2TokenEnc" TEXT,
ADD COLUMN "cs2LinkLostAt" TIMESTAMP(3),
ADD COLUMN "cs2AutoSyncedAt" TIMESTAMP(3);
