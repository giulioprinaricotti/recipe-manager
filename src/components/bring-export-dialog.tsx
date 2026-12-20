"use client";

import { useMemo, useState, useTransition } from "react";
import { CheckIcon, CopyIcon, ExternalLinkIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { AggregatableIngredient } from "@/lib/ingredient-aggregator";
import {
  BRING_LANGUAGES,
  parseBringLanguage,
  type BringLanguage,
} from "@/lib/ingredient-translator";
import {
  buildBringShoppingList,
  type BringShoppingListItem,
} from "@/lib/bring-shopping-list";
import {
  materializeCachedShoppingList,
  type CachedShoppingEntry,
} from "@/lib/ai-shopping-list-types";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "dueforchette:bring-lang";

function readStoredLanguage(): BringLanguage {
  if (typeof window === "undefined") return "it";
  try {
    return parseBringLanguage(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return "it";
  }
}

export function BringExportDialog({
  rawIngredients,
  buildBringUrl,
  initialCachedEntries = null,
  loadCachedEntries,
  onCopy,
}: {
  rawIngredients: AggregatableIngredient[];
  buildBringUrl: (lang: BringLanguage, skippedIndices: number[]) => string;
  initialCachedEntries?: CachedShoppingEntry[] | null;
  loadCachedEntries?: () => Promise<CachedShoppingEntry[] | null>;
  onCopy?: (text: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<BringLanguage>("it");
  const [loadedEntries, setLoadedEntries] = useState<CachedShoppingEntry[] | null>(
    null
  );
  const [toggledIndices, setToggledIndices] = useState<Record<number, boolean>>(
    {}
  );
  const [copied, setCopied] = useState(false);
  const [isLoadingAI, startLoadTransition] = useTransition();

  // Prefer server-passed fresh cache; otherwise use entries loaded on open.
  const activeEntries = initialCachedEntries ?? loadedEntries;

  const items = useMemo(() => {
    if (activeEntries) {
      return materializeCachedShoppingList(activeEntries, lang);
    }
    return buildBringShoppingList(rawIngredients, lang);
  }, [activeEntries, rawIngredients, lang]);

  function isChecked(item: BringShoppingListItem): boolean {
    if (item.index in toggledIndices) {
      return toggledIndices[item.index];
    }
    return !item.isPantry;
  }

  function toggleItem(item: BringShoppingListItem) {
    const current = isChecked(item);
    setToggledIndices((prev) => ({ ...prev, [item.index]: !current }));
    setCopied(false);
  }

  function selectLang(next: BringLanguage) {
    setLang(next);
    setToggledIndices({});
    setCopied(false);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors (private mode / quota).
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setLang(readStoredLanguage());
      setToggledIndices({});
      setCopied(false);
      if (!activeEntries && loadCachedEntries) {
        startLoadTransition(async () => {
          const entries = await loadCachedEntries();
          if (entries) {
            setLoadedEntries(entries);
          }
        });
      }
    }
    setOpen(nextOpen);
  }

  const regularItems = items.filter((i) => !i.isPantry);
  const pantryItems = items.filter((i) => i.isPantry);
  const skippedIndices = items.filter((i) => !isChecked(i)).map((i) => i.index);
  const selectedItems = items.filter((i) => isChecked(i));

  async function handleCopy() {
    const text = selectedItems.map((i) => i.formattedLine).join("\n");
    if (onCopy) {
      await onCopy(text);
    } else {
      await navigator.clipboard.writeText(text);
    }
    setCopied(true);
  }

  const bringUrl = open ? buildBringUrl(lang, skippedIndices) : "#";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Add to Bring
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Review shopping list</DialogTitle>
          <DialogDescription>
            Uncheck what you already have at home. Pantry staples start
            unchecked.
          </DialogDescription>
        </DialogHeader>

        {/* Language selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {BRING_LANGUAGES.map((option) => {
            const active = lang === option.code;
            return (
              <button
                key={option.code}
                type="button"
                onClick={() => selectLang(option.code)}
                className={cn(
                  "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background text-muted-foreground border-border hover:border-foreground hover:text-foreground"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable checklist */}
        {isLoadingAI ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            <span>Merging and cleaning ingredients...</span>
          </div>
        ) : (
          <div className="overflow-y-auto max-h-[46vh] -mx-1 px-1 space-y-3">
            {regularItems.length > 0 && (
              <div className="space-y-1">
                {regularItems.map((item) => (
                  <ChecklistRow
                    key={item.index}
                    item={item}
                    checked={isChecked(item)}
                    onToggle={() => toggleItem(item)}
                  />
                ))}
              </div>
            )}

            {pantryItems.length > 0 && (
              <div className="pt-2 border-t space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-2 pb-0.5">
                  Pantry (unchecked by default)
                </p>
                {pantryItems.map((item) => (
                  <ChecklistRow
                    key={item.index}
                    item={item}
                    checked={isChecked(item)}
                    onToggle={() => toggleItem(item)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer actions */}
        <div className="pt-2 border-t space-y-2">
          <p className="text-xs text-muted-foreground">
            {isLoadingAI
              ? "Preparing list..."
              : `${selectedItems.length} of ${items.length} ${
                  items.length === 1 ? "item" : "items"
                } selected`}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            {!isLoadingAI && selectedItems.length > 0 ? (
              <Button asChild className="flex-1">
                <a href={bringUrl}>
                  <ExternalLinkIcon className="size-4 mr-1.5" />
                  Open in Bring!
                </a>
              </Button>
            ) : (
              <Button className="flex-1" disabled>
                <ExternalLinkIcon className="size-4 mr-1.5" />
                Open in Bring!
              </Button>
            )}
            <Button
              variant="outline"
              onClick={handleCopy}
              disabled={isLoadingAI || selectedItems.length === 0}
            >
              {copied ? (
                <>
                  <CheckIcon className="size-4 mr-1.5" />
                  Copied
                </>
              ) : (
                <>
                  <CopyIcon className="size-4 mr-1.5" />
                  Copy list
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ChecklistRow({
  item,
  checked,
  onToggle,
}: {
  item: BringShoppingListItem;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm cursor-pointer hover:bg-muted/60 transition-colors select-none",
        !checked && "text-muted-foreground"
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="size-4 rounded accent-primary cursor-pointer shrink-0"
      />
      <span className={cn("flex-1 min-w-0", !checked && "line-through")}>
        {item.formattedLine}
      </span>
    </label>
  );
}
