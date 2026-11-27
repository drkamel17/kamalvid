"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Link } from "@/navigation";

export default function LandingCTA() {
  const t = useTranslations("landing.cta");

  return (
    <section
      aria-labelledby="landing-cta-title"
      className="w-full border-t border-border bg-card"
    >
      <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="flex flex-col items-start justify-between gap-8 rounded-2xl border border-border bg-primary/[0.02] p-8 sm:flex-row sm:items-center sm:p-12">
          <div className="max-w-xl">
            <h2
              id="landing-cta-title"
              className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              {t("title")}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t("subtitle")}</p>
          </div>
          <Link
            href="/editor"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
          >
            {t("button")}
            <Icon icon="lucide:arrow-right" width={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
