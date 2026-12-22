-- AlterTable
ALTER TABLE "GiftIdea" ADD COLUMN "givenAt" TIMESTAMP(3);

-- Уже подаренным ставим дату последнего изменения
UPDATE "GiftIdea" SET "givenAt" = "updatedAt" WHERE "status" = 'given';
