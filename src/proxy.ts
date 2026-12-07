import { NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE, supportedLocales } from "@/lib/i18n/config";

// The CDN cache key does not include Accept-Language or cookies, and
// Next.js overwrites Vary on page responses, so per-language cache entries
// cannot be separated with Vary. Instead, non-default locales are rewritten
// to carry a `__l` query parameter, which puts them in their own CDN cache
// entry. The default locale (zh) keeps clean URLs. Locale resolution here
// must mirror src/i18n/request.ts.
const CACHE_DEFAULT_LOCALE = "zh";

function resolveLocale(request: NextRequest): string {
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  if (cookieLocale && supportedLocales.includes(cookieLocale)) {
    return cookieLocale;
  }
  const acceptLanguage = request.headers.get("accept-language");
  if (acceptLanguage) {
    const candidates = acceptLanguage
      .split(",")
      .map((part) => {
        const [lang, qPart] = part.trim().split(";");
        const q = qPart ? parseFloat(qPart.split("=")[1]) : 1;
        return { lang: lang.trim().toLowerCase(), q };
      })
      .sort((a, b) => b.q - a.q);
    for (const { lang } of candidates) {
      const base = lang.split("-")[0];
      if (supportedLocales.includes(base)) return base;
      if (supportedLocales.includes(lang)) return lang;
    }
  }
  return CACHE_DEFAULT_LOCALE;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Rewrite .prompt.md and .prompt.yml requests to the raw API route
  if (pathname.startsWith("/prompts/") && (pathname.endsWith(".prompt.md") || pathname.endsWith(".prompt.yml"))) {
    const id = pathname.slice("/prompts/".length);
    const url = request.nextUrl.clone();
    url.pathname = `/api/prompts/${id}/raw`;
    return NextResponse.rewrite(url);
  }

  // Rewrite machine-readable bot files to the bots API route
  if (pathname === "/bots.json") {
    const url = request.nextUrl.clone();
    url.pathname = "/api/bots";
    return NextResponse.rewrite(url);
  }
  const botFile = pathname.match(/^\/bots\/([A-Za-z0-9_-]+)(\.md|\.json|\/SKILL\.md)$/);
  if (botFile) {
    const [, slug, suffix] = botFile;
    const url = request.nextUrl.clone();
    url.pathname = `/api/bots/${slug}/${suffix === ".json" ? "json" : suffix === ".md" ? "md" : "skill"}`;
    return NextResponse.rewrite(url);
  }

  // Add pathname and query headers for layout detection
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  requestHeaders.set("x-search", request.nextUrl.search);

  // CDN caching for public pages is configured in next.config.ts headers()
  // (Vercel-CDN-Cache-Control); headers set here do not survive Next.js
  // page rendering, so they are not set in the proxy.
  const locale = resolveLocale(request);
  if (
    locale !== CACHE_DEFAULT_LOCALE &&
    request.method === "GET" &&
    !pathname.startsWith("/api/")
  ) {
    const url = request.nextUrl.clone();
    if (url.searchParams.get("__l") !== locale) {
      url.searchParams.set("__l", locale);
      return NextResponse.rewrite(url, {
        request: { headers: requestHeaders },
      });
    }
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
