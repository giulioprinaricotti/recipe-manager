-- Run this in the Supabase SQL Editor before deploying the AI weekly shopping list cache.
-- Safe and idempotent: both columns are nullable.

ALTER TABLE "MealPlan"
  ADD COLUMN IF NOT EXISTS "shoppingListCache" JSONB,
  ADD COLUMN IF NOT EXISTS "shoppingListHash" TEXT;
