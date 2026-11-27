"use client";

import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Button } from "@/components/ui/button";

type Theme = "light" | "dark";

const COOKIE_NAME = "kamalvid_theme_pref";

export function ThemeSwitcher() {
  const t = useTranslations("header");
  const [theme, setTheme] = useState<Theme>("dark");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const applyTheme = (next: Theme) => {
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.cookie = `${COOKIE_NAME}=${next}; path=/; max-age=31536000; samesite=lax`;
    setIsOpen(false);
  };

  return (
    <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="outline"
          className="text-xs"
          aria-label={t("theme")}
          aria-haspopup="menu"
          aria-expanded={isOpen}
        >
          <Icon
            icon={theme === "dark" ? "lucide:moon" : "lucide:sun"}
            width={16}
            height={16}
            aria-hidden="true"
          />
          <Icon
            icon="solar:alt-arrow-down-linear"
            width={14}
            className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </Button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="min-w-36 border border-border bg-popover p-1 text-popover-foreground shadow-xl animate-in fade-in slide-in-from-top-2 duration-200"
          sideOffset={5}
        >
          {(["light", "dark"] as Theme[]).map((value) => (
            <DropdownMenu.Item
              key={value}
              onSelect={() => applyTheme(value)}
              className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm outline-none transition-colors ${
                theme === value
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
              }`}
            >
              <Icon
                icon={value === "light" ? "lucide:sun" : "lucide:moon"}
                width={16}
                aria-hidden="true"
              />
              <span className="flex-1">{value === "light" ? t("themeLight") : t("themeDark")}</span>
              {theme === value && (
                <Icon icon="lucide:check" width={14} aria-hidden="true" />
              )}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
