DELETE FROM "UserAppGrant"
WHERE "appId" IN (
  SELECT "id" FROM "App" WHERE "slug" IN ('stats', 'links', 'buy', 'study')
);

UPDATE "App"
SET "active" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" IN ('stats', 'links', 'buy', 'study');

DROP TABLE IF EXISTS "StudyItemUrl";
DROP TABLE IF EXISTS "StudyItem";
DROP TABLE IF EXISTS "StudySection";
DROP TABLE IF EXISTS "BuyListItem";
DROP TABLE IF EXISTS "BuyListMember";
DROP TABLE IF EXISTS "BuyList";
