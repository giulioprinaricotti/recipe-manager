"use client";

import { useState, useTransition, type ReactNode } from "react";
import { X, Plus, GitBranch, Sparkles, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type {
  CleanedIngredientRow,
  IngredientSuggestionDiff,
} from "@/lib/ingredient-cleaner";
import { suggestIngredientCleanupsAction } from "./actions";
import { IngredientAutocomplete } from "./ingredient-autocomplete";
import type {
  EditableIngredient,
  EditableInstruction,
  RecipeContentData,
} from "./types";

interface EditRecipeFormProps {
  initialIngredients: EditableIngredient[];
  initialInstructions: EditableInstruction[];
  header?: ReactNode;
  onSave: (data: RecipeContentData) => Promise<{ error: string } | void>;
  onSuccess?: () => void;
  onCancel?: () => void;
  saveLabel?: string;
}

const emptyAddRow = { name: "", quantity: "", unit: "", optional: false, alternativeGroupId: null as string | null };

export function EditRecipeForm({
  initialIngredients,
  initialInstructions,
  header,
  onSave,
  onSuccess,
  onCancel,
  saveLabel = "Save Recipe",
}: EditRecipeFormProps) {
  const [ingredients, setIngredients] = useState(initialIngredients);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [addRow, setAddRow] = useState(emptyAddRow);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<
    Array<IngredientSuggestionDiff & { targetKey: string | "__addRow__" }>
  >([]);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);
  const [isCheckingCleanup, startCleanupTransition] = useTransition();

  function formatRowPreview(row: CleanedIngredientRow): string {
    return [row.quantity, row.unit, row.name].filter(Boolean).join(" ");
  }

  function handleCheckCleanups() {
    setCleanupNotice(null);
    const rows = [
      ...ingredients.map((ing) => ({
        targetKey: ing.key,
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
      })),
      ...(addRow.name.trim()
        ? [
            {
              targetKey: "__addRow__" as const,
              name: addRow.name,
              quantity: addRow.quantity,
              unit: addRow.unit,
            },
          ]
        : []),
    ];

    startCleanupTransition(async () => {
      const result = await suggestIngredientCleanupsAction(
        rows.map((r) => ({ name: r.name, quantity: r.quantity, unit: r.unit }))
      );
      if ("error" in result) {
        setCleanupNotice(result.error);
        setSuggestions([]);
        return;
      }
      if (result.diffs.length === 0) {
        setSuggestions([]);
        setCleanupNotice("All ingredients look clean.");
        return;
      }
      setSuggestions(
        result.diffs.map((d) => ({
          ...d,
          targetKey: rows[d.index].targetKey,
        }))
      );
    });
  }

  function applySuggestion(
    sug: IngredientSuggestionDiff & { targetKey: string | "__addRow__" }
  ) {
    if (sug.targetKey === "__addRow__") {
      setAddRow((prev) => ({
        ...prev,
        name: sug.suggested.name,
        quantity: sug.suggested.quantity ?? "",
        unit: sug.suggested.unit ?? "",
      }));
    } else {
      setIngredients((prev) =>
        prev.map((ing) =>
          ing.key === sug.targetKey
            ? {
                ...ing,
                name: sug.suggested.name,
                quantity: sug.suggested.quantity ?? "",
                unit: sug.suggested.unit ?? "",
              }
            : ing
        )
      );
    }
    setSuggestions((prev) => prev.filter((s) => s.targetKey !== sug.targetKey));
  }

  function dismissSuggestion(targetKey: string) {
    setSuggestions((prev) => prev.filter((s) => s.targetKey !== targetKey));
  }

  function applyAllSuggestions() {
    for (const sug of suggestions) {
      applySuggestion(sug);
    }
    setSuggestions([]);
  }

  function updateIngredient(
    key: string,
    field: keyof EditableIngredient,
    value: string
  ) {
    setIngredients((prev) =>
      prev.map((ing) => (ing.key === key ? { ...ing, [field]: value } : ing))
    );
  }

  function toggleQb(key: string) {
    setIngredients((prev) =>
      prev.map((ing) => {
        if (ing.key !== key) return ing;
        if (ing.quantity === "q.b.") {
          return { ...ing, quantity: "", unit: "" };
        }
        return { ...ing, quantity: "q.b.", unit: "" };
      })
    );
  }

  function toggleOptional(key: string) {
    setIngredients((prev) =>
      prev.map((ing) =>
        ing.key === key ? { ...ing, optional: !ing.optional } : ing
      )
    );
  }

  function addAlternative(key: string) {
    setIngredients((prev) => {
      const idx = prev.findIndex((ing) => ing.key === key);
      if (idx === -1) return prev;
      const target = prev[idx];
      const groupId = target.alternativeGroupId ?? crypto.randomUUID();
      const updated = [...prev];
      // Ensure the target has the group ID
      updated[idx] = { ...target, alternativeGroupId: groupId };
      // Insert new alternative right after
      const newAlt: EditableIngredient = {
        key: crypto.randomUUID(),
        name: "",
        quantity: "",
        unit: "",
        optional: target.optional,
        alternativeGroupId: groupId,
      };
      updated.splice(idx + 1, 0, newAlt);
      return updated;
    });
  }

  function handleRemoveIngredient(key: string) {
    setIngredients((prev) => {
      const target = prev.find((ing) => ing.key === key);
      const filtered = prev.filter((ing) => ing.key !== key);
      // If removing leaves only 1 in the group, ungroup it
      if (target?.alternativeGroupId) {
        const remaining = filtered.filter(
          (ing) => ing.alternativeGroupId === target.alternativeGroupId
        );
        if (remaining.length === 1) {
          return filtered.map((ing) =>
            ing.alternativeGroupId === target.alternativeGroupId
              ? { ...ing, alternativeGroupId: null }
              : ing
          );
        }
      }
      return filtered;
    });
  }

  function addIngredient() {
    if (!addRow.name.trim()) return;
    setIngredients((prev) => [
      ...prev,
      { key: crypto.randomUUID(), ...addRow },
    ]);
    setAddRow(emptyAddRow);
  }

  function toggleAddRowQb() {
    if (addRow.quantity === "q.b.") {
      setAddRow({ ...addRow, quantity: "", unit: "" });
    } else {
      setAddRow({ ...addRow, quantity: "q.b.", unit: "" });
    }
  }

  function updateInstruction(key: string, description: string) {
    setInstructions((prev) =>
      prev.map((step) => (step.key === key ? { ...step, description } : step))
    );
  }

  function removeInstruction(key: string) {
    setInstructions((prev) => prev.filter((step) => step.key !== key));
  }

  function addInstruction() {
    setInstructions((prev) => [
      ...prev,
      { key: crypto.randomUUID(), description: "" },
    ]);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);

    const allIngredients = addRow.name.trim()
      ? [...ingredients, { key: crypto.randomUUID(), ...addRow }]
      : ingredients;
    const filteredIngredients = allIngredients.filter(
      (ing) => ing.name.trim() !== ""
    );
    const filteredInstructions = instructions.filter(
      (step) => step.description.trim() !== ""
    );

    const result = await onSave({
      ingredients: filteredIngredients.map((ing) => ({
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
        optional: ing.optional,
        alternativeGroupId: ing.alternativeGroupId,
      })),
      instructions: filteredInstructions.map((step) => ({
        description: step.description,
      })),
    });

    setSaving(false);

    if (result && "error" in result) {
      setError(result.error);
    } else {
      onSuccess?.();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {header}

      {/* Ingredients */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-medium">Ingredients</h3>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCheckCleanups}
            disabled={
              isCheckingCleanup ||
              (!addRow.name.trim() &&
                ingredients.every((ing) => !ing.name.trim()))
            }
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            {isCheckingCleanup ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                Checking...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 mr-1" />
                Clean up
              </>
            )}
          </Button>
        </div>

        {cleanupNotice && (
          <p className="text-xs text-muted-foreground mb-2">{cleanupNotice}</p>
        )}

        {suggestions.length > 0 && (
          <div className="rounded-lg border bg-muted/40 p-3 mb-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium">
                Did you mean? ({suggestions.length}{" "}
                {suggestions.length === 1 ? "suggestion" : "suggestions"})
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  onClick={applyAllSuggestions}
                  className="h-6 px-2 text-xs"
                >
                  Apply all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSuggestions([])}
                  className="h-6 px-2 text-xs"
                >
                  Dismiss
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              {suggestions.map((sug) => (
                <div
                  key={sug.targetKey}
                  className="flex items-center justify-between gap-2 rounded-md bg-background border px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground line-through">
                      {formatRowPreview(sug.original)}
                    </span>
                    <span className="text-muted-foreground">→</span>
                    <span className="font-medium text-foreground">
                      {formatRowPreview(sug.suggested)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => applySuggestion(sug)}
                      className="h-6 w-6"
                      title="Accept suggestion"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => dismissSuggestion(sug.targetKey)}
                      className="h-6 w-6 text-muted-foreground"
                      title="Dismiss suggestion"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3 sm:space-y-2">
          {ingredients.map((ing, i) => {
            const prevIng = ingredients[i - 1];
            const isGrouped = !!ing.alternativeGroupId;
            const isContinuation =
              isGrouped && prevIng?.alternativeGroupId === ing.alternativeGroupId;

            return (
              <div key={ing.key}>
                {isContinuation && (
                  <div className="flex items-center pl-5 py-0.5">
                    <span className="text-xs text-muted-foreground">or</span>
                  </div>
                )}
                <div
                  className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:flex-nowrap [&>:first-child]:basis-[calc(100%-2.75rem)] sm:[&>:first-child]:basis-0 [&>:last-child]:order-1 sm:[&>:last-child]:order-none [&>:not(:first-child):not(:last-child)]:order-2 sm:[&>:not(:first-child):not(:last-child)]:order-none ${
                    isGrouped ? "pl-3 border-l-2 border-blue-400" : ""
                  }`}
                >
                  <IngredientAutocomplete
                    value={ing.name}
                    onChange={(v) => updateIngredient(ing.key, "name", v)}
                  />
                  <Input
                    value={ing.quantity}
                    onChange={(e) =>
                      updateIngredient(ing.key, "quantity", e.target.value)
                    }
                    placeholder="Qty"
                    className="w-14 sm:w-20"
                    disabled={ing.quantity === "q.b."}
                  />
                  <Input
                    value={ing.unit}
                    onChange={(e) =>
                      updateIngredient(ing.key, "unit", e.target.value)
                    }
                    placeholder="Unit"
                    className="w-14 sm:w-16"
                    disabled={ing.quantity === "q.b."}
                  />
                  <Button
                    type="button"
                    variant={ing.quantity === "q.b." ? "default" : "outline"}
                    size="sm"
                    className="shrink-0 text-xs px-2"
                    onClick={() => toggleQb(ing.key)}
                  >
                    q.b.
                  </Button>
                  <Button
                    type="button"
                    variant={ing.optional ? "default" : "outline"}
                    size="sm"
                    className="shrink-0 text-xs px-2"
                    onClick={() => toggleOptional(ing.key)}
                  >
                    Opt.
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0 text-muted-foreground"
                    onClick={() => addAlternative(ing.key)}
                    title="Add alternative"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => handleRemoveIngredient(ing.key)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}

          {/* Add ingredient row */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-3 border-t border-dashed sm:flex-nowrap [&>:first-child]:basis-full sm:[&>:first-child]:basis-0">
            <IngredientAutocomplete
              value={addRow.name}
              onChange={(v) => setAddRow({ ...addRow, name: v })}
              placeholder="Add ingredient..."
            />
            <Input
              value={addRow.quantity}
              onChange={(e) =>
                setAddRow({ ...addRow, quantity: e.target.value })
              }
              placeholder="Qty"
              className="w-14 sm:w-20"
              disabled={addRow.quantity === "q.b."}
            />
            <Input
              value={addRow.unit}
              onChange={(e) =>
                setAddRow({ ...addRow, unit: e.target.value })
              }
              placeholder="Unit"
              className="w-14 sm:w-16"
              disabled={addRow.quantity === "q.b."}
            />
            <Button
              type="button"
              variant={addRow.quantity === "q.b." ? "default" : "outline"}
              size="sm"
              className="shrink-0 text-xs px-2"
              onClick={toggleAddRowQb}
            >
              q.b.
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={addIngredient}
              disabled={!addRow.name.trim()}
            >
              <Plus className="h-4 w-4 mr-1" />
              Add
            </Button>
          </div>
        </div>
      </section>

      {/* Instructions */}
      <section>
        <h3 className="text-sm font-medium mb-2">Steps</h3>
        <div className="space-y-2">
          {instructions.map((step, i) => (
            <div key={step.key} className="flex items-start gap-2">
              <span className="text-sm text-muted-foreground font-medium w-6 shrink-0 pt-2.5">
                {i + 1}.
              </span>
              <Textarea
                value={step.description}
                onChange={(e) =>
                  updateInstruction(step.key, e.target.value)
                }
                className="min-h-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 mt-1 text-muted-foreground hover:text-destructive"
                onClick={() => removeInstruction(step.key)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={addInstruction}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Step
          </Button>
        </div>
      </section>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex gap-2">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={saving}
            className="flex-1"
          >
            Cancel
          </Button>
        )}
        <Button onClick={handleSave} disabled={saving} className="flex-1">
          {saving ? "Saving..." : saveLabel}
        </Button>
      </div>
    </div>
  );
}
