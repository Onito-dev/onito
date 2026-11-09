-- Per-product indexing override. NULL means the storefront defaults to index,follow.
ALTER TABLE "products" ADD COLUMN "robots" TEXT;
