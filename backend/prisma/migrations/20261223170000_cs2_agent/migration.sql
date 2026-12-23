-- Токены Steam больше не хранятся на сервере: вход выполняет домашний ПК.
ALTER TABLE "SteamProfile" DROP COLUMN "cs2TokenEnc",
ADD COLUMN "cs2AutoLinked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Cs2Agent" (
    "userId" BIGINT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cs2Agent_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cs2Agent_keyHash_key" ON "Cs2Agent"("keyHash");

-- AddForeignKey
ALTER TABLE "Cs2Agent" ADD CONSTRAINT "Cs2Agent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
