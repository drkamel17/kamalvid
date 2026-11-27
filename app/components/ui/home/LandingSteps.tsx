"use client";

import { useTranslations } from "next-intl";

export default function LandingSteps() {
  const t = useTranslations("landing.steps");
  const items = t.raw("items") as { title: string; description: string }[];

  return (
    <section
      aria-labelledby="landing-steps-title"
      className="w-full border-b border-border bg-background"
    >
      <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
            {t("eyebrow")}
          </p>
          <h2
            id="landing-steps-title"
            className="mt-4 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
          >
            {t("title")}
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">{t("subtitle")}</p>
        </div>

        <ol className="mt-12 grid gap-8 sm:grid-cols-3 sm:gap-6">
          {items.map((item, i) => (
            <li key={i} className="relative border-t border-border pt-6">
              <span className="text-[11px] font-semibold tracking-[0.2em] text-muted-foreground/60">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-3 text-base font-medium text-foreground">{item.title}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{item.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
