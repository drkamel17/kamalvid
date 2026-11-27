"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Link } from "@/navigation";

export default function LandingHero() {
  const t = useTranslations("landing.hero");
  const notes = t.raw("notes") as { icon: string; text: string }[];

  return (
    <section
      aria-labelledby="landing-hero-title"
      className="relative w-full overflow-hidden border-b border-border bg-background"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(56,132,255,0.10)_0%,transparent_65%)]"
      />
      <div className="relative mx-auto max-w-5xl px-6 py-24 sm:py-32 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-primary/[0.03] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-blue-400" aria-hidden="true" />
          {t("eyebrow")}
        </span>

        <h1
          id="landing-hero-title"
          className="mt-8 text-4xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-6xl"
        >
          {t("title1")}
          <br />
          <span className="text-muted-foreground/80">{t("title2")}</span>
        </h1>

        <p className="mx-auto mt-7 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          {t("subtitle")}
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/editor"
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
          >
            <Icon icon="lucide:play" width={16} aria-hidden="true" />
            {t("primaryCta")}
          </Link>
          <Link
            href="/guide"
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-border px-5 text-sm font-medium text-foreground/80 transition-colors hover:border-primary/30 hover:text-foreground"
          >
            {t("secondaryCta")}
            <Icon icon="lucide:arrow-up-right" width={16} aria-hidden="true" />
          </Link>
        </div>

        <ul className="mx-auto mt-14 flex max-w-3xl flex-wrap items-center justify-center gap-x-8 gap-y-3 border-t border-border pt-8">
          {notes.map((note, i) => (
            <li key={i} className="flex items-center gap-2 text-[13px] text-muted-foreground/80">
              <Icon icon={note.icon} width={15} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {note.text}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
