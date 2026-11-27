import {
  StructuredData,
  generateWebAppSchema,
  generateOrganizationSchema,
  generateWebSiteSchema,
} from "@/app/components/seo/StructuredData";
import type { Metadata } from "next";
import FAQ from "@/app/components/ui/home/FAQ";
import LandingHero from "@/app/components/ui/home/LandingHero";
import LandingHighlights from "@/app/components/ui/home/LandingHighlights";
import LandingSteps from "@/app/components/ui/home/LandingSteps";
import LandingCTA from "@/app/components/ui/home/LandingCTA";
import { buildPageMetadata } from "@/lib/seo";
import { setRequestLocale } from "next-intl/server";

type Props = {
  params: Promise<{ locale: string }>;
};

const HOME_COPY = {
  en: {
    title: "Create Professional Demos in Seconds",
    description:
      "Record your screen, add cinematic zooms and export a polished demo with no watermark. Everything runs in your browser.",
    keywords: ["video editor", "screen recorder", "professional demos", "video zoom", "3D mockups", "kamalvid"],
  },
  fr: {
    title: "Créez des démos professionnelles en quelques secondes",
    description:
      "Enregistrez votre écran, ajoutez des zooms cinématographiques et exportez une démo impeccable sans filigrane. Tout dans votre navigateur.",
    keywords: ["éditeur vidéo", "enregistreur d'écran", "démos professionnelles", "zoom vidéo", "mockups 3D", "kamalvid"],
  },
  ar: {
    title: "أنشئ عروضاً توضيحية احترافية في ثوانٍ",
    description:
      "سجّل شاشتك، أضف تكبيرات سينمائية وصدّر عرضاً توضيحياً متقناً دون علامة مائية. كل شيء في متصفحك.",
    keywords: ["محرر فيديو", "مسجل الشاشة", "عروض توضيحية", "تكبير الفيديو", "قوالب 3D", "kamalvid"],
  },
} as const;

type HomeLocale = keyof typeof HOME_COPY;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const copy = HOME_COPY[locale as HomeLocale] ?? HOME_COPY.en;

  return buildPageMetadata({
    locale,
    path: "",
    title: copy.title,
    description: copy.description,
    keywords: [...copy.keywords],
  });
}

export default async function Home({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const schemaLocale = (locale in HOME_COPY ? locale : "en") as HomeLocale;

  return (
    <>
      <StructuredData data={generateWebAppSchema(schemaLocale)} />
      <StructuredData data={generateWebSiteSchema(schemaLocale)} />
      <StructuredData data={generateOrganizationSchema()} />

      <main className="flex w-full flex-col bg-[#08090b]">
        <LandingHero />
        <LandingHighlights />
        <LandingSteps />
        <FAQ />
        <LandingCTA />
      </main>
    </>
  );
}
