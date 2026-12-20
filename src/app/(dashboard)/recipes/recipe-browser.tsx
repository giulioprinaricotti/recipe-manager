"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  CalendarClockIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TagBadge } from "@/components/tag-badge";
import { TAG_CATEGORIES, getTag, getTagsByCategory } from "@/lib/tags";
import {
  filterAndRankRecipes,
  type ProteinFilter,
  type SearchableRecipe,
} from "@/lib/recipe-search";
import type { SeasonSlug } from "@/lib/meal-history";
import { cn } from "@/lib/utils";
import { FavouriteButton } from "./favourite-button";

export interface RecipeBrowserItem extends SearchableRecipe {
  imageUrl: string | null;
  prepTime: number | null;
  cookTime: number | null;
  servings: number | null;
  isOwn: boolean;
  isLegacyShared: boolean;
  authorName: string;
  updatedAtMs: number;
  lastCookedMs: number | null;
  lastCookedLabel: string;
}

type SortMode = "updated" | "least-recent";

function parseSort(value: string | null): SortMode {
  return value === "least-recent" ? "least-recent" : "updated";
}

function parseProteinFilter(value: string | null): ProteinFilter {
  if (
    value === "no-meat" ||
    value === "vegetarian" ||
    value === "fish" ||
    value === "meat"
  ) {
    return value;
  }
  return "all";
}

export function RecipeBrowser({
  recipes,
  currentSeason,
}: {
  recipes: RecipeBrowserItem[];
  currentSeason: SeasonSlug;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [activeTags, setActiveTags] = useState<string[]>(
    () => searchParams.get("tags")?.split(",").filter(Boolean) ?? []
  );
  const [sort, setSort] = useState<SortMode>(() =>
    parseSort(searchParams.get("sort"))
  );
  const [proteinFilter, setProteinFilter] = useState<ProteinFilter>(() =>
    parseProteinFilter(searchParams.get("protein"))
  );
  const [showAllFilters, setShowAllFilters] = useState(false);

  // Sync filters to URL without triggering full server round-trips on each keystroke.
  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (activeTags.length > 0) params.set("tags", activeTags.join(","));
    if (sort !== "updated") params.set("sort", sort);
    if (proteinFilter !== "all") params.set("protein", proteinFilter);

    const qs = params.toString();
    const nextUrl = qs ? `${pathname}?${qs}` : pathname;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [pathname, query, activeTags, sort, proteinFilter]);

  // Press "/" anywhere outside an input to jump straight to search.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function toggleTag(slug: string) {
    setActiveTags((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }

  function toggleProtein(next: ProteinFilter) {
    setProteinFilter((prev) => (prev === next ? "all" : next));
  }

  function clearAll() {
    setQuery("");
    setActiveTags([]);
    setProteinFilter("all");
  }

  const results = useMemo(() => {
    const matches = filterAndRankRecipes(recipes, {
      query,
      activeTags,
      proteinFilter,
    });

    if (query.trim()) {
      // Primary order: search relevance score; tie-break by selected sort mode.
      return [...matches].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (sort === "least-recent") {
          return compareLeastRecent(a.recipe, b.recipe);
        }
        return b.recipe.updatedAtMs - a.recipe.updatedAtMs;
      });
    }

    if (sort === "least-recent") {
      return [...matches].sort((a, b) =>
        compareLeastRecent(a.recipe, b.recipe)
      );
    }

    return matches;
  }, [recipes, query, activeTags, proteinFilter, sort]);

  const seasonTag = getTag(currentSeason);
  const quickTagSlugs = new Set<string>([
    currentSeason,
    "less-than-20min",
    "one-pan",
  ]);
  const extraActiveTagCount = activeTags.filter(
    (slug) => !quickTagSlugs.has(slug)
  ).length;
  const hasAnyFilter =
    query.trim().length > 0 || activeTags.length > 0 || proteinFilter !== "all";

  if (recipes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <h2 className="text-2xl font-semibold">No recipes yet</h2>
        <p className="mt-2 text-muted-foreground">
          Start building your collection by adding your first recipe.
        </p>
        <Button asChild className="mt-6">
          <Link href="/recipes/new">Add Your First Recipe</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      {/* Search + Sort bar */}
      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <div className="relative flex-1">
          <SearchIcon className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by dish or ingredient (IT / FR / EN)..."
            aria-label="Search recipes"
            className="pl-9 pr-9"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
            >
              <XIcon className="size-4" />
            </button>
          )}
        </div>
        <Select value={sort} onValueChange={(v) => setSort(parseSort(v))}>
          <SelectTrigger className="w-full sm:w-[210px]" aria-label="Sort recipes">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="updated">Recently updated</SelectItem>
            <SelectItem value="least-recent">Least recently cooked</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Compact quick filters row */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {seasonTag && (
          <FilterChip
            active={activeTags.includes(seasonTag.slug)}
            activeClasses={seasonTag.colorClasses}
            onClick={() => toggleTag(seasonTag.slug)}
          >
            {seasonTag.label}
          </FilterChip>
        )}
        <FilterChip
          active={proteinFilter === "no-meat"}
          activeClasses="bg-emerald-100 text-emerald-800"
          onClick={() => toggleProtein("no-meat")}
        >
          No meat
        </FilterChip>
        <FilterChip
          active={proteinFilter === "vegetarian"}
          activeClasses="bg-green-100 text-green-800"
          onClick={() => toggleProtein("vegetarian")}
        >
          Vegetarian
        </FilterChip>
        <FilterChip
          active={activeTags.includes("less-than-20min")}
          activeClasses="bg-blue-100 text-blue-800"
          onClick={() => toggleTag("less-than-20min")}
        >
          &lt; 20 min
        </FilterChip>
        <FilterChip
          active={activeTags.includes("one-pan")}
          activeClasses="bg-amber-100 text-amber-800"
          onClick={() => toggleTag("one-pan")}
        >
          One Pan
        </FilterChip>

        <button
          type="button"
          onClick={() => setShowAllFilters((prev) => !prev)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors border cursor-pointer",
            showAllFilters || extraActiveTagCount > 0
              ? "bg-secondary text-secondary-foreground border-border"
              : "bg-background text-muted-foreground border-border hover:border-foreground"
          )}
        >
          <SlidersHorizontalIcon className="size-3" />
          All tags
          {extraActiveTagCount > 0 && (
            <span className="rounded-full bg-foreground text-background px-1.5 text-[10px]">
              {extraActiveTagCount}
            </span>
          )}
        </button>

        {hasAnyFilter && (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs text-muted-foreground hover:text-foreground underline cursor-pointer ml-1"
          >
            Clear
          </button>
        )}
      </div>

      {/* Expandable full tag drawer */}
      {showAllFilters && (
        <div className="rounded-lg border bg-muted/30 p-3 mb-4 space-y-3">
          {TAG_CATEGORIES.map((cat) => {
            const tagsInCat = getTagsByCategory(cat.slug);
            if (tagsInCat.length === 0) return null;
            return (
              <div key={cat.slug}>
                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                  {cat.label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {tagsInCat.map((tag) => (
                    <FilterChip
                      key={tag.slug}
                      active={activeTags.includes(tag.slug)}
                      activeClasses={tag.colorClasses}
                      onClick={() => toggleTag(tag.slug)}
                    >
                      {tag.label}
                    </FilterChip>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Result count when filtering */}
      {hasAnyFilter && (
        <p className="text-xs text-muted-foreground mb-3">
          Showing {results.length} of {recipes.length} recipes
        </p>
      )}

      {/* Results grid */}
      {results.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <h2 className="text-xl font-semibold">No matching recipes</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Try another keyword (IT / FR / EN) or clear your filters.
          </p>
          <Button variant="outline" size="sm" onClick={clearAll} className="mt-4">
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map(({ recipe, matchedIngredients }) => (
            <div key={recipe.id} className="relative">
              <Link href={`/recipes/${recipe.id}`}>
                <Card className="hover:shadow-md transition-shadow overflow-hidden h-full">
                  {recipe.imageUrl && (
                    <img
                      src={recipe.imageUrl}
                      alt={recipe.title}
                      className="aspect-video w-full object-cover"
                    />
                  )}
                  <CardHeader>
                    <CardTitle>{recipe.title}</CardTitle>
                    {!recipe.isOwn && (
                      <p className="text-xs text-muted-foreground">
                        Shared by {recipe.authorName}
                      </p>
                    )}
                    {recipe.description && (
                      <CardDescription className="line-clamp-2">
                        {recipe.description}
                      </CardDescription>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {recipe.prepTime && <span>Prep: {recipe.prepTime}min</span>}
                      {recipe.cookTime && <span>Cook: {recipe.cookTime}min</span>}
                      {recipe.servings && <span>Serves: {recipe.servings}</span>}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-2">
                      <CalendarClockIcon className="size-3.5 shrink-0" />
                      <span>{recipe.lastCookedLabel}</span>
                    </div>
                    {query.trim() && matchedIngredients.length > 0 && (
                      <p className="text-xs text-muted-foreground mt-1.5 truncate">
                        Ingredient:{" "}
                        <span className="text-foreground font-medium">
                          {matchedIngredients.slice(0, 3).join(", ")}
                        </span>
                      </p>
                    )}
                    {recipe.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {recipe.tags.map((slug) => (
                          <TagBadge key={slug} slug={slug} />
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
              {recipe.isLegacyShared && (
                <div className="absolute top-2 right-2">
                  <FavouriteButton recipeId={recipe.id} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function compareLeastRecent(
  a: RecipeBrowserItem,
  b: RecipeBrowserItem
): number {
  // Never-cooked recipes first, then oldest cooked week first.
  if (a.lastCookedMs === null && b.lastCookedMs === null) {
    return b.updatedAtMs - a.updatedAtMs;
  }
  if (a.lastCookedMs === null) return -1;
  if (b.lastCookedMs === null) return 1;
  if (a.lastCookedMs !== b.lastCookedMs) {
    return a.lastCookedMs - b.lastCookedMs;
  }
  return b.updatedAtMs - a.updatedAtMs;
}

function FilterChip({
  active,
  activeClasses,
  onClick,
  children,
}: {
  active: boolean;
  activeClasses: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-medium transition-colors border cursor-pointer",
        active
          ? `${activeClasses} border-transparent`
          : "bg-background text-muted-foreground border-border hover:border-foreground"
      )}
    >
      {children}
    </button>
  );
}
