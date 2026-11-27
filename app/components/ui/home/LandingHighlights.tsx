"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";

export default function LandingHighlights() {
  const t = useTranslations("landing.highlights");
  const items = t.raw("items") as { icon: string; title: string; description: string }[];

  return (
    <section
      aria-labelledby="landing-highlights-title"
      className="w-full border-b border-border bg-card"
    >
      <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
            {t("eyebrow")}
          </p>
          <h2
            id="landing-highlights-title"
            className="mt-4 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
          >
            {t("title")}
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">{t("subtitle")}</p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {items.map((item, i) => (
            <article
              key={i}
              className="rounded-xl border border-border bg-primary/[0.02] p-7 transition-colors hover:border-white/[0.16] hover:bg-primary/[0.04]"
            >
              <span className="flex size-10 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-300">
                <Icon icon={item.icon} width={19} aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-base font-semibold text-foreground">{item.title}</h3>
              <p className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">{item.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
