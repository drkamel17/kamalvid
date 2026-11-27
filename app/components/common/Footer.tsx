"use client";

import { Link } from "@/navigation";
import Image from "next/image";
import { useTranslations } from "next-intl";

export default function Footer() {
  const t = useTranslations('footer');
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-background pt-16 pb-8" role="contentinfo">
      <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between gap-12 mb-16">
        <div className="w-full md:w-1/3">
          <div className="flex items-center gap-2 mb-4">
            <Link href="/" className="flex items-center gap-2 group" aria-label="Kamalvid - Go to home">
              <Image src="/svg/kamalvid-mark.svg" alt="" width={50} height={50} aria-hidden="true" />
              <Image src="/svg/kamalvid-complete-light.svg" alt="Kamalvid" width={100} height={50} className="logo-light-mode" />
              <Image src="/svg/kamalvid-wordmark.svg" alt="Kamalvid" width={100} height={50} className="logo-dark-mode" />
            </Link>
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t.rich('description', {
              recording: (chunks) => <span className="text-muted-foreground font-bold">{chunks}</span>,
              editing: (chunks) => <span className="text-muted-foreground font-bold">{chunks}</span>
            })}
          </p>
        </div>

        <div className="flex gap-12 md:gap-24">
          <nav aria-label={t('product')}>
            <h4 className="text-foreground font-medium text-sm mb-4">{t('product')}</h4>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li><Link href="/video-editor" className="hover:text-foreground transition-colors">{t('videoEditor')}</Link></li>
              <li><Link href="/screen-recorder" className="hover:text-foreground transition-colors">{t('screenRecorder')}</Link></li>
              <li><Link href="/guide" target="_blank" className="hover:text-foreground transition-colors">{t('guide')}</Link></li>
              <li><Link href="/editor" className="hover:text-foreground transition-colors">{t('editor')}</Link></li>
            </ul>
          </nav>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 pt-8 border-t border-border flex flex-col md:flex-row justify-between items-center gap-4">
        <span className="text-xs text-muted-foreground/80">© {currentYear} kamalvid  {t('rights')}</span>
      </div>
    </footer>
  );
}