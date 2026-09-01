-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "payload" JSONB;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "payload" JSONB;

-- AlterTable
ALTER TABLE "publishers" ADD COLUMN     "payload" JSONB;
