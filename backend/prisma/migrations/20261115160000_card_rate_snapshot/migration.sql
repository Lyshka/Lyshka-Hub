-- CreateTable
CREATE TABLE "CardRateSnapshot" (
    "id" TEXT NOT NULL DEFAULT 'priorbank-card',
    "usdBuy" DOUBLE PRECISION,
    "usdSell" DOUBLE PRECISION,
    "eurBuy" DOUBLE PRECISION,
    "eurSell" DOUBLE PRECISION,
    "date" TEXT,
    "time" TEXT,
    "prevUsdBuy" DOUBLE PRECISION,
    "prevUsdSell" DOUBLE PRECISION,
    "prevEurBuy" DOUBLE PRECISION,
    "prevEurSell" DOUBLE PRECISION,
    "prevDate" TEXT,
    "prevTime" TEXT,
    "notifiedSnapshot" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CardRateSnapshot_pkey" PRIMARY KEY ("id")
);
