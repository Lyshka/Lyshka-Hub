-- Заметок больше нет: уже написанные дописываем к названию, чтобы не потерять.
UPDATE "ShoppingItem" SET "title" = LEFT("title" || ', ' || "note", 120) WHERE "note" <> '';

-- AlterTable
ALTER TABLE "ShoppingItem" DROP COLUMN "note";
