"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  BRING_LANGUAGES,
  parseBringLanguage,
  type BringLanguage,
} from "@/lib/ingredient-translator";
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
  buildBringUrl,
  buildClipboardText,
  onCopy,
}: {
  buildBringUrl: (lang: BringLanguage) => string;
  buildClipboardText: (lang: BringLanguage) => string;
  onCopy?: (text: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<BringLanguage>(readStoredLanguage);
  const [copied, setCopied] = useState(false);

  function selectLang(next: BringLanguage) {
    setLang(next);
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
      setCopied(false);
    }
    setOpen(nextOpen);
  }

  async function handleCopy() {
    const text = buildClipboardText(lang);
    if (onCopy) {
      await onCopy(text);
    } else {
      await navigator.clipboard.writeText(text);
    }
    setCopied(true);
  }

  const bringUrl = open ? buildBringUrl(lang) : "#";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Add to Bring
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Export to Bring!</DialogTitle>
          <DialogDescription>
            Choose your Bring! app language so ingredients match the right
            icons.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2 my-1">
          {BRING_LANGUAGES.map((option) => {
            const active = lang === option.code;
            return (
              <button
                key={option.code}
                type="button"
                onClick={() => selectLang(option.code)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-sm font-medium transition-colors cursor-pointer",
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

        <div className="flex flex-col sm:flex-row gap-2 mt-2">
          <Button asChild className="flex-1">
            <a href={bringUrl} onClick={() => setOpen(false)}>
              <ExternalLinkIcon className="size-4 mr-1.5" />
              Open in Bring!
            </a>
          </Button>
          <Button variant="outline" onClick={handleCopy}>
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
      </DialogContent>
    </Dialog>
  );
}
