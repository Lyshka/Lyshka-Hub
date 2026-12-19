-- Keep intake history when a medication is deleted:
-- store a snapshot of the medication name and detach the intake instead of cascading.

ALTER TABLE "MedicationIntake" ADD COLUMN "medicationName" TEXT NOT NULL DEFAULT '';

UPDATE "MedicationIntake" AS i
SET "medicationName" = m."name"
FROM "Medication" AS m
WHERE i."medicationId" = m."id";

ALTER TABLE "MedicationIntake" DROP CONSTRAINT "MedicationIntake_medicationId_fkey";

ALTER TABLE "MedicationIntake" ALTER COLUMN "medicationId" DROP NOT NULL;

ALTER TABLE "MedicationIntake" ADD CONSTRAINT "MedicationIntake_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "Medication"("id") ON DELETE SET NULL ON UPDATE CASCADE;
