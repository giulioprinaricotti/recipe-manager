-- Run this in the Supabase SQL Editor before deploying the new search & suggest-week features.
-- Safe and idempotent: all columns are nullable, existing recipes remain valid until backfilled.

ALTER TABLE "Recipe"
  ADD COLUMN IF NOT EXISTS "searchIndex" TEXT,
  ADD COLUMN IF NOT EXISTS "proteinType" TEXT,
  ADD COLUMN IF NOT EXISTS "dishCategory" TEXT;
