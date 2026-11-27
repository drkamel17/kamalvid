import { type NextRequest, NextResponse } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { locales, defaultLocale } from "./i18n";

const intlMiddleware = createIntlMiddleware({
  locales,
  defaultLocale,
  localePrefix: "always",
  localeDetection: true,
});

export default function proxy(request: NextRequest) {
  const country = request.headers.get("x-vercel-ip-country") || "UNKNOWN";

  const intlResponse = intlMiddleware(request);
  intlResponse.headers.set("x-user-country", country);
  return intlResponse;
}

export const config = {
  matcher: [
    "/((?!api|ffmpeg|models|hdri|_next/static|_next/image|sitemap.xml|robots.txt|site.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4|avif|webm|wasm|js|glb|gltf|webmanifest|json|ico)$).*)",
  ],
};
