"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  CalendarClockIcon,
  CheckIcon,
  FlameIcon,
  RefreshCwIcon,
  ShuffleIcon,
  SparklesIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TagBadge } from "@/components/tag-badge";
import type { ProteinType } from "@/lib/recipe-enrichment";
import {
  formatTotalMinutes,
  getRecipeTotalMinutes,
  isIntenseRecipe,
  summarizeWeekEffort,
} from "@/lib/recipe-effort";
import { cn } from "@/lib/utils";
import {
  confirmSuggestedWeekAction,
  suggestWeekAction,
  swapSuggestedRecipeAction,
  type SuggestedRecipeDTO,
} from "./actions";

const PROTEIN_BADGE: Record<ProteinType, { label: string; className: string }> = {
  meat: { label: "Meat", className: "bg-rose-100 text-rose-800" },
  fish: { label: "Fish", className: "bg-cyan-100 text-cyan-800" },
  vegetarian: { label: "Vegetarian", className: "bg-green-100 text-green-800" },
  vegan: { label: "Vegan", className: "bg-emerald-100 text-emerald-800" },
};

export function SuggestWeekPanel({
  weekId,
  initialCount = 4,
  excludeIds = [],
  existingMeatCount = 0,
  existingIntenseCount = 0,
  autoStart = false,
  onCancel,
}: {
  weekId: string;
  initialCount?: number;
  excludeIds?: string[];
  existingMeatCount?: number;
  existingIntenseCount?: number;
  autoStart?: boolean;
  onCancel?: () => void;
}) {
  const isPartialFill = excludeIds.length > 0;
  const clampedInitial = Math.min(Math.max(initialCount, 1), 4);
  const [count, setCount] = useState<number>(clampedInitial);
  const [maxMeat, setMaxMeat] = useState<0 | 1 | null>(
    existingMeatCount >= 1 ? 0 : 1
  );
  const [draft, setDraft] = useState<SuggestedRecipeDTO[] | null>(null);
  const [seenIds, setSeenIds] = useState<string[]>(excludeIds);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSuggesting, startSuggestTransition] = useTransition();
  const [isConfirming, startConfirmTransition] = useTransition();

  const effectiveMaxMeat =
    maxMeat === null ? null : Math.max(0, maxMeat - existingMeatCount);
  const effectiveMaxIntense = Math.max(0, 1 - existingIntenseCount);

  function runSuggest(excludePrevious = false) {
    setError(null);
    startSuggestTransition(async () => {
      const currentIds = excludePrevious && draft ? draft.map((r) => r.id) : [];
      const allExcluded = Array.from(new Set([...excludeIds, ...currentIds]));
      const result = await suggestWeekAction(weekId, {
        count,
        maxMeat: effectiveMaxMeat,
        maxIntense: effectiveMaxIntense,
        excludeIds: allExcluded,
      });

      if ("error" in result) {
        setError(result.error);
        return;
      }

      if (result.recipes.length === 0) {
        // If excluding previous exhausted a small catalog, retry excluding only already-planned IDs.
        if (currentIds.length > 0) {
          const retry = await suggestWeekAction(weekId, {
            count,
            maxMeat: effectiveMaxMeat,
            maxIntense: effectiveMaxIntense,
            excludeIds,
          });
          if ("recipes" in retry && retry.recipes.length > 0) {
            setDraft(retry.recipes);
            setSeenIds(Array.from(new Set([...excludeIds, ...retry.recipes.map((r) => r.id)])));
            return;
          }
        }
        setError("Add a few recipes first to generate a weekly draft.");
        return;
      }

      setDraft(result.recipes);
      setSeenIds(Array.from(new Set([...excludeIds, ...result.recipes.map((r) => r.id)])));
    });
  }

  function handleSwap(recipeId: string) {
    if (!draft) return;
    setError(null);
    setSwappingId(recipeId);

    startSuggestTransition(async () => {
      const pinnedIds = draft
        .filter((r) => r.id !== recipeId)
        .map((r) => r.id);
      const excludeAll = Array.from(new Set([...excludeIds, ...seenIds, recipeId]));

      let result = await swapSuggestedRecipeAction(weekId, {
        pinnedIds,
        excludeIds: excludeAll,
        maxMeat: effectiveMaxMeat,
        maxIntense: effectiveMaxIntense,
      });

      // If we cycled through every recipe in the catalog, reset seenIds to just the current draft + planned.
      if ("recipe" in result && !result.recipe && excludeAll.length > draft.length + excludeIds.length) {
        result = await swapSuggestedRecipeAction(weekId, {
          pinnedIds,
          excludeIds: Array.from(new Set([...excludeIds, ...draft.map((r) => r.id)])),
          maxMeat: effectiveMaxMeat,
          maxIntense: effectiveMaxIntense,
        });
      }

      setSwappingId(null);

      if ("error" in result) {
        setError(result.error);
        return;
      }

      if (!result.recipe) {
        setError("No other recipes available to swap in.");
        return;
      }

      const replacement = result.recipe;
      setDraft((prev) =>
        prev ? prev.map((r) => (r.id === recipeId ? replacement : r)) : prev
      );
      setSeenIds((prev) => Array.from(new Set([...prev, replacement.id])));
    });
  }

  function handleConfirm() {
    if (!draft || draft.length === 0) return;
    setError(null);
    startConfirmTransition(async () => {
      const result = await confirmSuggestedWeekAction(
        weekId,
        draft.map((r) => r.id)
      );
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setDraft(null);
      onCancel?.();
    });
  }

  if (!draft) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center rounded-xl border border-dashed px-6">
        <SparklesIcon className="size-7 text-muted-foreground mb-2.5" />
        <h2 className="text-lg font-semibold">
          {isPartialFill
            ? `Suggest ${count} more ${count === 1 ? "recipe" : "recipes"}`
            : "No recipes planned yet"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground max-w-md">
          Start with an automatic draft from recipes you haven&apos;t cooked
          recently, matched to the season.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
          {!isPartialFill && (
            <div className="inline-flex rounded-lg border p-0.5 bg-muted/40 text-xs">
              {([3, 4] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={cn(
                    "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                    count === n
                      ? "bg-background shadow-xs text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {n} recipes
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex rounded-lg border p-0.5 bg-muted/40 text-xs">
            {(
              [
                { value: 1, label: "Max 1 meat" },
                { value: 0, label: "No meat" },
                { value: null, label: "Any" },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => setMaxMeat(opt.value)}
                className={cn(
                  "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                  maxMeat === opt.value
                    ? "bg-background shadow-xs text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 mt-4">
          <Button
            onClick={() => runSuggest(false)}
            disabled={isSuggesting}
          >
            <SparklesIcon className="size-4 mr-1.5" />
            {isSuggesting
              ? "Building draft..."
              : autoStart || isPartialFill
                ? `Suggest ${count}`
                : "Suggest week"}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} disabled={isSuggesting}>
              Cancel
            </Button>
          )}
        </div>

        {error && (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  const draftEffort = summarizeWeekEffort(draft);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-4 py-3">
        <div>
          <p className="text-sm font-medium">
            Suggested draft ({draft.length} recipes
            {draftEffort.timedCount > 0
              ? ` · ${formatTotalMinutes(draftEffort.totalMinutes)}`
              : ""}
            {draftEffort.intenseCount > 0
              ? ` · ${draftEffort.intenseCount} intense`
              : ""}
            {maxMeat === 1
              ? " · max 1 meat"
              : maxMeat === 0
                ? " · meat-free"
                : ""}
            )
          </p>
          <p className="text-xs text-muted-foreground">
            Swap individual cards or confirm to add them to this week.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => runSuggest(true)}
            disabled={isSuggesting || isConfirming}
          >
            <ShuffleIcon className="size-3.5 mr-1.5" />
            Suggest others
          </Button>
          <Button
            size="sm"
            onClick={handleConfirm}
            disabled={isSuggesting || isConfirming}
          >
            <CheckIcon className="size-3.5 mr-1.5" />
            {isConfirming ? "Saving..." : "Confirm week"}
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {draft.map((recipe) => {
          const protein = PROTEIN_BADGE[recipe.proteinType];
          const isSwapping = swappingId === recipe.id;
          return (
            <Card
              key={recipe.id}
              className="overflow-hidden flex flex-col justify-between"
            >
              <div>
                {recipe.imageUrl && (
                  <Link href={`/recipes/${recipe.id}`}>
                    <img
                      src={recipe.imageUrl}
                      alt={recipe.title}
                      className="aspect-video w-full object-cover"
                    />
                  </Link>
                )}
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/recipes/${recipe.id}`}
                      className="hover:underline"
                    >
                      <CardTitle className="text-base leading-snug">
                        {recipe.title}
                      </CardTitle>
                    </Link>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium shrink-0",
                        protein.className
                      )}
                    >
                      {protein.label}
                    </span>
                  </div>
                  {recipe.description && (
                    <CardDescription className="line-clamp-2">
                      {recipe.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {recipe.prepTime !== null && <span>Prep: {recipe.prepTime}m</span>}
                    {recipe.cookTime !== null && <span>Cook: {recipe.cookTime}m</span>}
                    {isIntenseRecipe(recipe) && (
                      <span className="inline-flex items-center gap-0.5 text-amber-700 font-medium">
                        <FlameIcon className="size-3" />
                        Intense ({formatTotalMinutes(getRecipeTotalMinutes(recipe) ?? 0)})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-2">
                    <CalendarClockIcon className="size-3.5 shrink-0" />
                    <span>{recipe.lastCookedLabel}</span>
                  </div>
                  {recipe.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {recipe.tags.slice(0, 4).map((slug) => (
                        <TagBadge key={slug} slug={slug} />
                      ))}
                    </div>
                  )}
                </CardContent>
              </div>
              <div className="px-6 pb-4 pt-1 flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSwap(recipe.id)}
                  disabled={isSuggesting || isConfirming}
                >
                  <RefreshCwIcon
                    className={cn(
                      "size-3.5 mr-1.5",
                      isSwapping && "animate-spin"
                    )}
                  />
                  {isSwapping ? "Swapping..." : "Swap"}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
