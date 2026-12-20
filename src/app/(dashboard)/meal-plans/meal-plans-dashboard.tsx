"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  CalendarClockIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  FlameIcon,
  PlusIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProteinType } from "@/lib/recipe-enrichment";
import {
  formatTotalMinutes,
  getRecipeTotalMinutes,
  isIntenseRecipe,
  summarizeWeekEffort,
} from "@/lib/recipe-effort";
import type { CachedShoppingEntry } from "@/lib/ai-shopping-list-types";
import type {
  OverdueIngredient,
  OverdueIngredientRecipe,
} from "@/lib/star-ingredients";
import { cn } from "@/lib/utils";
import {
  addRecipeToMealPlan,
  removeRecipeFromMealPlan,
} from "./[weekId]/actions";
import { AddRecipeDialog } from "./[weekId]/add-recipe-dialog";
import { ShareWeekToBringButton } from "./[weekId]/share-week-to-bring-button";
import { SuggestWeekPanel } from "./[weekId]/suggest-week-panel";

export interface PlannedRecipeItem {
  id: string;
  title: string;
  imageUrl: string | null;
  prepTime: number | null;
  cookTime: number | null;
  proteinType: ProteinType;
  ingredients: Array<{
    name: string;
    quantity: string | null;
    unit: string | null;
    optional: boolean;
    alternativeGroupId: string | null;
  }>;
}

export interface WeekSummary {
  weekId: string;
  label: string;
  shortRange: string;
  isPast: boolean;
  recipes: PlannedRecipeItem[];
  cachedShoppingEntries: CachedShoppingEntry[] | null;
}

export interface RecentCookedItem {
  id: string;
  title: string;
  weeksAgoLabel: string;
}

const PROTEIN_BADGE: Record<ProteinType, { label: string; className: string }> = {
  meat: { label: "Meat", className: "bg-rose-100 text-rose-800" },
  fish: { label: "Fish", className: "bg-cyan-100 text-cyan-800" },
  vegetarian: { label: "Veg", className: "bg-green-100 text-green-800" },
  vegan: { label: "Vegan", className: "bg-emerald-100 text-emerald-800" },
};

const TARGET_WEEK_SLOTS = 4;

export function MealPlansDashboard({
  userId,
  thisWeek,
  nextWeek,
  pastWeeks,
  futureWeeks,
  recentlyCooked,
  overdueIngredients,
  currentSeasonLabel,
}: {
  userId: string;
  thisWeek: WeekSummary;
  nextWeek: WeekSummary;
  pastWeeks: WeekSummary[];
  futureWeeks: WeekSummary[];
  recentlyCooked: RecentCookedItem[];
  overdueIngredients: OverdueIngredient[];
  currentSeasonLabel: string;
}) {
  const [mobileTab, setMobileTab] = useState<"this" | "next" | "history">(
    "this"
  );
  const [selectedIngredientSlug, setSelectedIngredientSlug] = useState<
    string | null
  >(() => overdueIngredients[0]?.slug ?? null);
  const [showPastArchive, setShowPastArchive] = useState(false);
  const [showPartialSuggest, setShowPartialSuggest] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedToNextIds, setAddedToNextIds] = useState<string[]>([]);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const thisEffort = summarizeWeekEffort(thisWeek.recipes);
  const nextEffort = summarizeWeekEffort(nextWeek.recipes);
  const nextMeatCount = nextWeek.recipes.filter(
    (r) => r.proteinType === "meat"
  ).length;
  const remainingSlots = Math.max(0, TARGET_WEEK_SLOTS - nextWeek.recipes.length);
  const nextWeekRecipeIds = new Set([
    ...nextWeek.recipes.map((r) => r.id),
    ...addedToNextIds,
  ]);

  function handleQuickAddToNext(recipeId: string) {
    setAddingId(recipeId);
    startTransition(async () => {
      const res = await addRecipeToMealPlan(nextWeek.weekId, recipeId);
      if ("success" in res) {
        setAddedToNextIds((prev) => [...prev, recipeId]);
      }
      setAddingId(null);
    });
  }

  function handleQuickRemove(weekId: string, recipeId: string) {
    const key = `${weekId}:${recipeId}`;
    setRemovingKey(key);
    startTransition(async () => {
      await removeRecipeFromMealPlan(weekId, recipeId);
      setRemovingKey(null);
    });
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-semibold">Meal Plans</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          What you&apos;re cooking now, next week&apos;s plan, and what hasn&apos;t
          been on the table in a while.
        </p>
      </div>

      {/* ================================================================
          MOBILE (< md): PROPOSTA B — TABBED WORKSPACE
         ================================================================ */}
      <div className="md:hidden space-y-4">
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-muted border"
          role="tablist"
          aria-label="Meal plan views"
        >
          {(
            [
              {
                id: "this",
                label: `This Week · ${thisWeek.recipes.length}`,
              },
              {
                id: "next",
                label: `Next Week · ${nextWeek.recipes.length}`,
              },
              {
                id: "history",
                label: "History",
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mobileTab === tab.id}
              onClick={() => setMobileTab(tab.id)}
              className={cn(
                "py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer",
                mobileTab === tab.id
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Mobile Tab: This Week */}
        {mobileTab === "this" && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    This Week
                  </p>
                  <CardTitle className="text-base mt-0.5">
                    {thisWeek.shortRange}
                  </CardTitle>
                  {thisEffort.timedCount > 0 && (
                    <div className="mt-1.5">
                      <EffortBadge
                        totalMinutes={thisEffort.totalMinutes}
                        intenseCount={thisEffort.intenseCount}
                      />
                    </div>
                  )}
                </div>
                <Link
                  href={`/meal-plans/${thisWeek.weekId}`}
                  className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center"
                >
                  Full view
                  <ChevronRightIcon className="size-3.5 ml-0.5" />
                </Link>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {thisWeek.recipes.length > 0 && (
                  <ShareWeekToBringButton
                    weekId={thisWeek.weekId}
                    userId={userId}
                    recipes={thisWeek.recipes}
                    initialCachedEntries={thisWeek.cachedShoppingEntries}
                  />
                )}
                <AddRecipeDialog weekId={thisWeek.weekId} />
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {thisWeek.recipes.length === 0 ? (
                <SuggestWeekPanel weekId={thisWeek.weekId} />
              ) : (
                <div className="space-y-2">
                  {thisWeek.recipes.map((recipe) => (
                    <CompactDishRow
                      key={recipe.id}
                      recipe={recipe}
                      removing={removingKey === `${thisWeek.weekId}:${recipe.id}`}
                      onRemove={() =>
                        handleQuickRemove(thisWeek.weekId, recipe.id)
                      }
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Mobile Tab: Next Week */}
        {mobileTab === "next" && (
          <Card className="border-primary/40">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Planning · Next Week
                  </p>
                  <CardTitle className="text-base mt-0.5">
                    {nextWeek.shortRange}
                  </CardTitle>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <MeatCounterBadge count={nextMeatCount} />
                  {nextEffort.timedCount > 0 && (
                    <EffortBadge
                      totalMinutes={nextEffort.totalMinutes}
                      intenseCount={nextEffort.intenseCount}
                    />
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {nextWeek.recipes.length > 0 && (
                  <ShareWeekToBringButton
                    weekId={nextWeek.weekId}
                    userId={userId}
                    recipes={nextWeek.recipes}
                    initialCachedEntries={nextWeek.cachedShoppingEntries}
                  />
                )}
                <AddRecipeDialog weekId={nextWeek.weekId} />
                {nextWeek.recipes.length > 0 && remainingSlots > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowPartialSuggest((v) => !v)}
                  >
                    <SparklesIcon className="size-3.5 mr-1.5" />
                    Suggest {remainingSlots} more
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-3">
              {nextWeek.recipes.length === 0 ? (
                <SuggestWeekPanel weekId={nextWeek.weekId} />
              ) : (
                <>
                  <div className="space-y-2">
                    {nextWeek.recipes.map((recipe) => (
                      <CompactDishRow
                        key={recipe.id}
                        recipe={recipe}
                        removing={
                          removingKey === `${nextWeek.weekId}:${recipe.id}`
                        }
                        onRemove={() =>
                          handleQuickRemove(nextWeek.weekId, recipe.id)
                        }
                      />
                    ))}
                  </div>
                  {showPartialSuggest && remainingSlots > 0 && (
                    <SuggestWeekPanel
                      weekId={nextWeek.weekId}
                      initialCount={remainingSlots}
                      excludeIds={nextWeek.recipes.map((r) => r.id)}
                      existingMeatCount={nextMeatCount}
                      onCancel={() => setShowPartialSuggest(false)}
                    />
                  )}
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* Mobile Tab: History */}
        {mobileTab === "history" && (
          <Card>
            <CardContent className="pt-6 space-y-5">
              <ArchiveWeeksList
                title="Past weeks"
                weeks={pastWeeks}
                emptyText="No past weeks yet."
              />
              {futureWeeks.length > 0 && (
                <ArchiveWeeksList
                  title="Further ahead"
                  weeks={futureWeeks}
                  emptyText=""
                />
              )}
            </CardContent>
          </Card>
        )}

        {/* Mobile Rotation Helpers (visible under This Week & Next Week) */}
        {mobileTab !== "history" && (
          <div className="space-y-4">
            {overdueIngredients.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Ingredients you haven&apos;t used · {currentSeasonLabel}
                    </CardTitle>
                    <Link
                      href="/recipes?sort=least-recent"
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      All recipes ›
                    </Link>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <OverdueIngredientsPanel
                    ingredients={overdueIngredients}
                    selectedSlug={selectedIngredientSlug}
                    onSelect={setSelectedIngredientSlug}
                    nextWeekRecipeIds={nextWeekRecipeIds}
                    addingId={addingId}
                    onAddToNext={handleQuickAddToNext}
                  />
                </CardContent>
              </Card>
            )}

            {recentlyCooked.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Cooked lately (last 3 weeks)
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex flex-wrap gap-1.5">
                    {recentlyCooked.map((item) => (
                      <Link
                        key={item.id}
                        href={`/recipes/${item.id}`}
                        className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted"
                      >
                        <span className="truncate max-w-[180px]">
                          {item.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {item.weeksAgoLabel}
                        </span>
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* ================================================================
          DESKTOP (>= md): PROPOSTA C — KITCHEN BOARD
         ================================================================ */}
      <div className="hidden md:block space-y-5">
        {/* 1. Compact This Week Strip */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  This Week
                </span>
                <span className="text-sm font-medium">
                  {thisWeek.shortRange}
                </span>
                <span className="text-xs text-muted-foreground">
                  ({thisWeek.recipes.length}{" "}
                  {thisWeek.recipes.length === 1 ? "meal" : "meals"})
                </span>
                {thisEffort.timedCount > 0 && (
                  <EffortBadge
                    totalMinutes={thisEffort.totalMinutes}
                    intenseCount={thisEffort.intenseCount}
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                {thisWeek.recipes.length > 0 && (
                  <ShareWeekToBringButton
                    weekId={thisWeek.weekId}
                    userId={userId}
                    recipes={thisWeek.recipes}
                    initialCachedEntries={thisWeek.cachedShoppingEntries}
                  />
                )}
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/meal-plans/${thisWeek.weekId}`}>
                    Open
                    <ChevronRightIcon className="size-3.5 ml-0.5" />
                  </Link>
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {thisWeek.recipes.length === 0 ? (
              <div className="flex items-center justify-between rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
                <span>No meals planned for this week yet.</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/meal-plans/${thisWeek.weekId}`}>
                      <SparklesIcon className="size-3.5 mr-1.5" />
                      Suggest week
                    </Link>
                  </Button>
                  <AddRecipeDialog weekId={thisWeek.weekId} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {thisWeek.recipes.map((recipe) => {
                  const badge = PROTEIN_BADGE[recipe.proteinType];
                  const totalTime = getRecipeTotalMinutes(recipe);
                  const intense = isIntenseRecipe(recipe);
                  return (
                    <div
                      key={recipe.id}
                      className="group relative rounded-lg border bg-muted/35 p-2.5 hover:bg-muted/60 transition-colors"
                    >
                      <Link
                        href={`/recipes/${recipe.id}`}
                        className="block pr-5"
                      >
                        <div className="flex items-start gap-2.5">
                          <RecipeMiniThumb
                            title={recipe.title}
                            imageUrl={recipe.imageUrl}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium leading-snug line-clamp-2">
                              {recipe.title}
                            </p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span
                                className={cn(
                                  "inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                                  badge.className
                                )}
                              >
                                {badge.label}
                              </span>
                              {totalTime !== null && totalTime > 0 && (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-0.5 text-[10px]",
                                    intense
                                      ? "text-amber-700 font-medium"
                                      : "text-muted-foreground"
                                  )}
                                >
                                  {intense && <FlameIcon className="size-2.5" />}
                                  {formatTotalMinutes(totalTime)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickRemove(thisWeek.weekId, recipe.id)
                        }
                        disabled={
                          removingKey === `${thisWeek.weekId}:${recipe.id}`
                        }
                        aria-label={`Remove ${recipe.title}`}
                        className="absolute top-1.5 right-1.5 p-1 rounded-full text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-destructive hover:text-destructive-foreground transition-opacity cursor-pointer"
                      >
                        <XIcon className="size-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 2. Next Week Protagonist */}
        <Card className="border-primary/40">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Planning · Next Week
                </p>
                <CardTitle className="text-lg mt-0.5">
                  {nextWeek.shortRange}
                </CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <MeatCounterBadge count={nextMeatCount} />
                {nextEffort.timedCount > 0 && (
                  <EffortBadge
                    totalMinutes={nextEffort.totalMinutes}
                    intenseCount={nextEffort.intenseCount}
                  />
                )}
                {nextWeek.recipes.length > 0 && remainingSlots > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowPartialSuggest((v) => !v)}
                  >
                    <SparklesIcon className="size-3.5 mr-1.5" />
                    Suggest {remainingSlots} more
                  </Button>
                )}
                {nextWeek.recipes.length > 0 && (
                  <ShareWeekToBringButton
                    weekId={nextWeek.weekId}
                    userId={userId}
                    recipes={nextWeek.recipes}
                    initialCachedEntries={nextWeek.cachedShoppingEntries}
                  />
                )}
                <AddRecipeDialog weekId={nextWeek.weekId} />
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0 space-y-4">
            {nextWeek.recipes.length === 0 ? (
              <SuggestWeekPanel weekId={nextWeek.weekId} />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {nextWeek.recipes.map((recipe) => (
                    <CompactDishRow
                      key={recipe.id}
                      recipe={recipe}
                      removing={
                        removingKey === `${nextWeek.weekId}:${recipe.id}`
                      }
                      onRemove={() =>
                        handleQuickRemove(nextWeek.weekId, recipe.id)
                      }
                    />
                  ))}
                  {Array.from({ length: remainingSlots }).map((_, idx) => (
                    <div
                      key={`empty-slot-${idx}`}
                      className="flex items-center justify-between rounded-lg border border-dashed px-3.5 py-3 text-xs text-muted-foreground"
                    >
                      <span>
                        Open slot {nextWeek.recipes.length + idx + 1} of{" "}
                        {TARGET_WEEK_SLOTS}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPartialSuggest(true)}
                        className="text-foreground hover:underline font-medium cursor-pointer"
                      >
                        Auto-fill
                      </button>
                    </div>
                  ))}
                </div>

                {showPartialSuggest && remainingSlots > 0 && (
                  <SuggestWeekPanel
                    weekId={nextWeek.weekId}
                    initialCount={remainingSlots}
                    excludeIds={nextWeek.recipes.map((r) => r.id)}
                    existingMeatCount={nextMeatCount}
                    existingIntenseCount={nextEffort.intenseCount}
                    onCancel={() => setShowPartialSuggest(false)}
                  />
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* 3. Rotation Radar */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Rotation Radar
              </CardTitle>
              <Link
                href="/recipes?sort=least-recent"
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                All least recently cooked ›
              </Link>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="grid grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-medium mb-2.5">
                  Recently cooked (last 3 weeks)
                </h3>
                {recentlyCooked.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nothing logged in the last 3 weeks yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {recentlyCooked.slice(0, 8).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-sm py-1 border-b last:border-b-0"
                      >
                        <Link
                          href={`/recipes/${item.id}`}
                          className="truncate hover:underline"
                        >
                          {item.title}
                        </Link>
                        <span className="text-xs text-muted-foreground shrink-0">
                          {item.weeksAgoLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-medium mb-2.5">
                  Ingredients you haven&apos;t used · {currentSeasonLabel}
                </h3>
                {overdueIngredients.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    You&apos;ve been rotating through all your seasonal
                    ingredients!
                  </p>
                ) : (
                  <OverdueIngredientsPanel
                    ingredients={overdueIngredients}
                    selectedSlug={selectedIngredientSlug}
                    onSelect={setSelectedIngredientSlug}
                    nextWeekRecipeIds={nextWeekRecipeIds}
                    addingId={addingId}
                    onAddToNext={handleQuickAddToNext}
                  />
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4. Collapsed Archive Footer */}
        <div>
          <button
            type="button"
            onClick={() => setShowPastArchive((v) => !v)}
            className="w-full flex items-center justify-between rounded-lg border bg-card px-4 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <span>
              Past &amp; other weeks ({pastWeeks.length} past
              {futureWeeks.length > 0
                ? ` · ${futureWeeks.length} further ahead`
                : ""}
              )
            </span>
            <ChevronDownIcon
              className={cn(
                "size-4 transition-transform",
                showPastArchive && "rotate-180"
              )}
            />
          </button>

          {showPastArchive && (
            <Card className="mt-2">
              <CardContent className="pt-5 grid grid-cols-2 gap-6">
                <ArchiveWeeksList
                  title="Past weeks"
                  weeks={pastWeeks}
                  emptyText="No past weeks yet."
                />
                <ArchiveWeeksList
                  title="Further ahead"
                  weeks={futureWeeks}
                  emptyText="No later weeks."
                />
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function EffortBadge({
  totalMinutes,
  intenseCount,
}: {
  totalMinutes: number;
  intenseCount: number;
}) {
  const tone =
    intenseCount > 2
      ? "bg-rose-100 text-rose-800"
      : intenseCount === 2
        ? "bg-amber-100 text-amber-800"
        : "bg-muted text-muted-foreground";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        tone
      )}
      title="Total prep + cook time across planned meals. Intense = 50m+ total or 30m+ prep."
    >
      <ClockIcon className="size-3" />
      <span>{formatTotalMinutes(totalMinutes)}</span>
      {intenseCount > 0 && (
        <>
          <span>·</span>
          <span>{intenseCount} intense</span>
        </>
      )}
    </span>
  );
}

function MeatCounterBadge({ count }: { count: number }) {
  const overCap = count > 1;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        overCap
          ? "bg-rose-100 text-rose-800"
          : count === 1
            ? "bg-amber-100 text-amber-800"
            : "bg-emerald-100 text-emerald-800"
      )}
    >
      Meat: {count} / 1
    </span>
  );
}

function RecipeMiniThumb({
  title,
  imageUrl,
}: {
  title: string;
  imageUrl: string | null;
}) {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={title}
        className="w-9 h-9 rounded-md object-cover shrink-0"
      />
    );
  }
  return (
    <div className="w-9 h-9 rounded-md bg-muted border flex items-center justify-center text-xs font-medium text-muted-foreground shrink-0">
      {title.charAt(0).toUpperCase()}
    </div>
  );
}

function CompactDishRow({
  recipe,
  removing,
  onRemove,
}: {
  recipe: PlannedRecipeItem;
  removing: boolean;
  onRemove: () => void;
}) {
  const badge = PROTEIN_BADGE[recipe.proteinType];
  const totalTime = getRecipeTotalMinutes(recipe);
  const intense = isIntenseRecipe(recipe);

  return (
    <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-2.5 hover:bg-muted/50 transition-colors">
      <Link
        href={`/recipes/${recipe.id}`}
        className="flex items-center gap-3 flex-1 min-w-0"
      >
        <RecipeMiniThumb title={recipe.title} imageUrl={recipe.imageUrl} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{recipe.title}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span
              className={cn(
                "inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                badge.className
              )}
            >
              {badge.label}
            </span>
            {totalTime !== null && totalTime > 0 && (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-[11px]",
                  intense
                    ? "text-amber-700 font-medium"
                    : "text-muted-foreground"
                )}
              >
                {intense && <FlameIcon className="size-3" />}
                {formatTotalMinutes(totalTime)}
                {intense && " · intense"}
              </span>
            )}
          </div>
        </div>
      </Link>
      <button
        type="button"
        onClick={onRemove}
        disabled={removing}
        aria-label={`Remove ${recipe.title}`}
        className="p-1.5 rounded-full text-muted-foreground hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50 cursor-pointer shrink-0"
      >
        <XIcon className="size-3.5" />
      </button>
    </div>
  );
}

function OverdueIngredientsPanel({
  ingredients,
  selectedSlug,
  onSelect,
  nextWeekRecipeIds,
  addingId,
  onAddToNext,
}: {
  ingredients: OverdueIngredient[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
  nextWeekRecipeIds: Set<string>;
  addingId: string | null;
  onAddToNext: (recipeId: string) => void;
}) {
  const active =
    ingredients.find((i) => i.slug === selectedSlug) ?? ingredients[0];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {ingredients.map((ing) => {
          const isActive = active?.slug === ing.slug;
          return (
            <button
              key={ing.slug}
              type="button"
              onClick={() => onSelect(ing.slug)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                isActive
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted/40 text-foreground border-border hover:border-foreground"
              )}
            >
              <span>{ing.label}</span>
              <span
                className={cn(
                  "text-[11px]",
                  isActive
                    ? "text-primary-foreground/80"
                    : "text-muted-foreground"
                )}
              >
                {ing.lastCookedShort}
              </span>
            </button>
          );
        })}
      </div>

      {active && (
        <div className="space-y-2">
          {active.recipes.map((recipe) => (
            <OverdueRecipeRow
              key={recipe.id}
              recipe={recipe}
              added={nextWeekRecipeIds.has(recipe.id)}
              adding={addingId === recipe.id}
              onAdd={() => onAddToNext(recipe.id)}
            />
          ))}
          {active.totalRecipeCount > active.recipes.length && (
            <Link
              href={`/recipes?q=${encodeURIComponent(active.searchQuery)}`}
              className="inline-block text-xs text-muted-foreground hover:text-foreground pt-0.5"
            >
              See all {active.totalRecipeCount} recipes with{" "}
              {active.label.toLowerCase()} ›
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function OverdueRecipeRow({
  recipe,
  added,
  adding,
  onAdd,
}: {
  recipe: OverdueIngredientRecipe;
  added: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  const badge = PROTEIN_BADGE[recipe.proteinType];
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/35 px-3 py-2">
      <div className="min-w-0 flex-1">
        <Link
          href={`/recipes/${recipe.id}`}
          className="text-sm font-medium truncate block hover:underline"
        >
          {recipe.title}
        </Link>
        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
          <span
            className={cn(
              "inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-medium",
              badge.className
            )}
          >
            {badge.label}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarClockIcon className="size-3" />
            {recipe.lastCookedLabel}
          </span>
        </div>
      </div>
      {added ? (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0 px-2">
          <CheckIcon className="size-3.5" />
          In Next
        </span>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={onAdd}
          disabled={adding}
          className="shrink-0 h-7 px-2.5 text-xs"
        >
          <PlusIcon className="size-3 mr-1" />
          {adding ? "Adding..." : "Next"}
        </Button>
      )}
    </div>
  );
}

function ArchiveWeeksList({
  title,
  weeks,
  emptyText,
}: {
  title: string;
  weeks: WeekSummary[];
  emptyText: string;
}) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
        {title}
      </h3>
      {weeks.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="divide-y">
          {weeks.map((week) => (
            <Link
              key={week.weekId}
              href={`/meal-plans/${week.weekId}`}
              className="flex items-center justify-between gap-3 py-2 text-xs hover:bg-muted/40 rounded px-1.5 -mx-1.5 transition-colors"
            >
              <span className="font-medium shrink-0">{week.shortRange}</span>
              <span className="text-muted-foreground truncate flex-1 text-right">
                {week.recipes.length > 0
                  ? week.recipes.map((r) => r.title).join(", ")
                  : "No meals planned"}
              </span>
              <ChevronRightIcon className="size-3.5 text-muted-foreground shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
