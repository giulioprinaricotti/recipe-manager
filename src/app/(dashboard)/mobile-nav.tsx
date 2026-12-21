"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SignOutButton } from "./sign-out-button";

export function MobileNav({ userName, isAdmin }: { userName: string | null | undefined; isAdmin?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </Button>
      <SheetContent side="left" className="w-64">
        <SheetHeader>
          <SheetTitle>dueforchette</SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-2 px-4">
          <Link
            href="/recipes"
            onClick={() => setOpen(false)}
            className="rounded-md px-3 py-2 text-sm font-medium hover:bg-accent"
          >
            Recipes
          </Link>
          <Link
            href="/meal-plans"
            onClick={() => setOpen(false)}
            className="rounded-md px-3 py-2 text-sm font-medium hover:bg-accent"
          >
            Meal Plans
          </Link>
          {isAdmin && (
            <Link
              href="/invite"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium hover:bg-accent"
            >
              Invite
            </Link>
          )}
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="rounded-md px-3 py-2 text-sm font-medium hover:bg-accent"
          >
            Settings
          </Link>
          <Link
            href="/how-it-works"
            onClick={() => setOpen(false)}
            className="rounded-md px-3 py-2 text-sm font-medium hover:bg-accent"
          >
            How It Works
          </Link>
        </nav>
        <div className="flex flex-col gap-2 border-t px-4 pt-4">
          {userName && (
            <span className="text-sm text-muted-foreground">{userName}</span>
          )}
          <SignOutButton />
        </div>
      </SheetContent>
    </Sheet>
  );
}
