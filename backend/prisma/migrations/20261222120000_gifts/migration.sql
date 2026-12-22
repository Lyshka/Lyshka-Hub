-- CreateTable
CREATE TABLE "GiftPerson" (
    "id" TEXT NOT NULL,
    "userId" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT NOT NULL DEFAULT '',
    "emoji" TEXT NOT NULL DEFAULT '🎁',
    "occasion" TEXT NOT NULL DEFAULT '',
    "dateMonth" INTEGER,
    "dateDay" INTEGER,
    "budget" DOUBLE PRECISION,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GiftPerson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GiftIdea" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL DEFAULT '',
    "price" DOUBLE PRECISION,
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'idea',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GiftIdea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GiftPerson_userId_idx" ON "GiftPerson"("userId");

-- CreateIndex
CREATE INDEX "GiftIdea_personId_idx" ON "GiftIdea"("personId");

-- AddForeignKey
ALTER TABLE "GiftPerson" ADD CONSTRAINT "GiftPerson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftIdea" ADD CONSTRAINT "GiftIdea_personId_fkey" FOREIGN KEY ("personId") REFERENCES "GiftPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
