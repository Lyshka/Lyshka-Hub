-- CreateTable
CREATE TABLE "PayoutDay" (
    "date" TEXT NOT NULL,
    "visaRate" DOUBLE PRECISION NOT NULL,
    "eurBuy" DOUBLE PRECISION NOT NULL,
    "bestVisaRate" DOUBLE PRECISION NOT NULL,
    "bestEurBuy" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutDay_pkey" PRIMARY KEY ("date")
);

-- Кэш курса Visa заменён историей по дням.
ALTER TABLE "CardRateSnapshot" DROP COLUMN "visaRate",
DROP COLUMN "prevVisaRate";
