import { SEO_BASE_URL, SEO_ICON_ABSOLUTE, SEO_OG_IMAGE } from "@/lib/seo";

type WebApplicationSchema = {
  '@context': 'https://schema.org';
  '@type': 'WebApplication';
  name: string;
  applicationCategory: 'MultimediaApplication';
  operatingSystem: 'Any';
  offers: {
    '@type': 'Offer';
    price: '0';
    priceCurrency: 'USD';
  };
  description: string;
  url: string;
  inLanguage?: string;
  image?: string;
  author?: {
    '@type': 'Organization' | 'Person';
    name: string;
    url?: string;
  };
  featureList?: string[];
};

type OrganizationSchema = {
  '@context': 'https://schema.org';
  '@type': 'Organization';
  name: string;
  url: string;
  logo?: string;
  sameAs?: string[];
  contactPoint?: {
    '@type': 'ContactPoint';
    contactType: string;
    email?: string;
  };
};

type WebSiteSchema = {
  '@context': 'https://schema.org';
  '@type': 'WebSite';
  name: string;
  alternateName?: string;
  url: string;
  inLanguage?: string;
  publisher?: {
    '@type': 'Organization';
    name: string;
    url: string;
    logo?: string;
  };
};

type BreadcrumbSchema = {
  '@context': 'https://schema.org';
  '@type': 'BreadcrumbList';
  itemListElement: Array<{
    '@type': 'ListItem';
    position: number;
    name: string;
    item?: string;
  }>;
};

type FAQItem = { q: string; a: string };

type FAQPageSchema = {
  "@context": "https://schema.org";
  "@type": "FAQPage";
  inLanguage?: string;
  mainEntity: Array<{
    "@type": "Question";
    name: string;
    acceptedAnswer: { "@type": "Answer"; text: string };
  }>;
};

type VideoObjectSchema = {
  "@context": "https://schema.org";
  "@type": "VideoObject";
  name: string;
  description: string;
  thumbnailUrl: string;
  uploadDate?: string;
  contentUrl?: string;
  embedUrl?: string;
  duration?: string;
  inLanguage?: string;
};

type HowToSchema = {
  "@context": "https://schema.org";
  "@type": "HowTo";
  name: string;
  description?: string;
  inLanguage?: string;
  totalTime?: string;
  step: Array<{ "@type": "HowToStep"; name: string; text: string; url?: string }>;
};

type StructuredDataProps = {
  data: WebApplicationSchema | OrganizationSchema | WebSiteSchema | BreadcrumbSchema | FAQPageSchema | VideoObjectSchema | HowToSchema | Record<string, unknown>;
};

export function StructuredData({ data }: StructuredDataProps) {
  return (
    <script
      id={`structured-data-${data['@type']}`}
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
      suppressHydrationWarning
    />
  );
}

export function generateVideoObjectSchema(locale: string): VideoObjectSchema {
  const content: Record<string, { name: string; description: string }> = {
    en: {
      name: "Kamalvid  — Online video editor with cinematic zooms",
      description: "Demo of the free online video editor: screen recorder, cinematic zooms, 3D mockups and HD export without watermark.",
    },
    fr: {
      name: "Kamalvid  — Éditeur vidéo en ligne avec zooms cinématographiques",
      description: "Démo de l'éditeur vidéo en ligne gratuit : enregistreur d'écran, zooms cinématographiques, mockups 3D et export HD sans filigrane.",
    },
    ar: {
      name: "Kamalvid  — محرر فيديو على الإنترنت بتكبيرات سينمائية",
      description: "عرض لمحرر الفيديو المجاني على الإنترنت: مسجل الشاشة، تكبيرات سينمائية، قوالب أجهزة ثلاثية الأبعاد وتصدير عالي الدقة دون علامة مائية.",
    },
  };
  const c = content[locale] ?? content.en;
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: c.name,
    description: c.description,
    thumbnailUrl: `${SEO_BASE_URL}/images/pages/preview-editor-poster.webp`,
    contentUrl: `${SEO_BASE_URL}/videos/hero/demo-preview-editor.mp4`,
    embedUrl: `${SEO_BASE_URL}/${locale}`,
    uploadDate: "2026-01-01T00:00:00+00:00",
    duration: "PT30S",
    inLanguage: locale,
  };
}

export function generateHowToSchema(
  locale: string,
  t: {
    (key: string, values?: Record<string, unknown>): string;
    raw: (key: string) => unknown;
  }
): HowToSchema {
  const getPlain = (key: string): string => {
    try {
      const raw = t.raw(key);
      if (typeof raw === "string") return raw.replace(/<[^>]*>/g, "");
    } catch {}
    try {
      // Rich text keys need dummy tag handlers
      return t(key, {
        tab: (chunks: unknown) => String(chunks ?? ""),
        window: (chunks: unknown) => String(chunks ?? ""),
        hide: (chunks: unknown) => String(chunks ?? ""),
        countdown: (chunks: unknown) => String(chunks ?? ""),
      } as unknown as Record<string, unknown>);
    } catch {
      return key;
    }
  };

  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: getPlain("title"),
    description: getPlain("subtitle"),
    inLanguage: locale,
    totalTime: "PT2M",
    step: [1, 2, 3, 4].map((n) => ({
      "@type": "HowToStep",
      name: getPlain(`step${n}.title`),
      text: getPlain(`step${n}.description`),
      url: `${SEO_BASE_URL}/${locale}/guide#step-${n}`,
    })),
  };
}

export function generateWebAppSchema(locale: 'en' | 'fr' | 'ar'): WebApplicationSchema {
  const baseUrl = SEO_BASE_URL;

  const content = {
    en: {
      name: 'kamalvid - Online Video Editor',
      description: 'Free AI-powered online video editor. Screen recorder, cinematic zooms, professional mockups, and HD export without watermark.',
      features: ['HD screen recording','AI-powered cinematic zooms','Professional mockups','No watermark','High quality export','Free online editor'],
    },
    fr: {
      name: 'kamalvid - Éditeur vidéo en ligne',
      description: 'Éditeur vidéo en ligne gratuit. Enregistreur d’écran, zooms cinématographiques, mockups professionnels et export HD sans filigrane.',
      features: ['Enregistrement HD','Zooms cinématographiques','Mockups professionnels','Sans filigrane','Export haute qualité','Éditeur gratuit'],
    },
    ar: {
      name: 'kamalvid - محرر فيديو على الإنترنت',
      description: 'محرر فيديو مجاني على الإنترنت. مسجل الشاشة، تكبيرات سينمائية، قوالب أجهزة احترافية وتصدير عالي الدقة دون علامة مائية.',
      features: ['تسجيل عالي الدقة','تكبيرات سينمائية','قوالب أجهزة احترافية','بدون علامة مائية','تصدير عالي الجودة','محرر مجاني'],
    },
  };

  const { name, description, features } = content[locale];

  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    description,
    url: `${baseUrl}/${locale}`,
    inLanguage: locale,
    image: SEO_OG_IMAGE.url,
    author: {
      '@type': 'Person',
      name: 'Cristian Olivera',
      url: baseUrl,
    },
    featureList: features,
  };
}

export function generateOrganizationSchema(): OrganizationSchema {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'kamalvid',
    url: SEO_BASE_URL,
    logo: SEO_ICON_ABSOLUTE.logo,
    sameAs: ['https://github.com/CristianOlivera1/openvid'],
  };
}

export function generateWebSiteSchema(locale: 'en' | 'fr' | 'ar'): WebSiteSchema {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Kamalvid',
    alternateName: 'kamalvid',
    url: `${SEO_BASE_URL}/${locale}`,
    inLanguage: locale,
    publisher: {
      '@type': 'Organization',
      name: 'kamalvid',
      url: SEO_BASE_URL,
      logo: SEO_ICON_ABSOLUTE.logo,
    },
  };
}
