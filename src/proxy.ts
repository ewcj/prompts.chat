import { NextRequest, NextResponse } from "next/server";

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

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  // CDN-cache public pages for anonymous crawler traffic. Search engines
  // crawl thousands of prompt pages; without this every hit runs a full
  // server render plus database queries. Logged-in requests (session
  // cookie present) and human browsers are never shared-cached.
  if (request.method === "GET" && isCacheablePublicPath(pathname) && !hasSessionCookie(request)) {
    const ua = request.headers.get("user-agent") ?? "";
    if (CRAWLER_UA.test(ua)) {
      response.headers.set(
        "Cache-Control",
        "public, s-maxage=3600, stale-while-revalidate=86400"
      );
    }
  }

  return response;
}

const CRAWLER_UA =
  /(bot|crawler|spider|slurp|mediapartners|facebookexternalhit|bingpreview|duckduckgo|baiduspider|yandex|sogou|exabot|ia_archiver|gptbot|chatgpt-user|claudebot|claude-web|anthropic|ccbot|bytespider|amazonbot|applebot|meta-externalagent|perplexitybot|youbot|cohere-ai|diffbot|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot)/i;

const SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIES.some((name) => request.cookies.has(name));
}

function isCacheablePublicPath(pathname: string): boolean {
  if (pathname === "/" || pathname === "/prompts.json" || pathname === "/prompts.csv") {
    return true;
  }
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/feed")
  ) {
    return false;
  }
  if (/\/(edit|new|changes)(\/|$)/.test(pathname)) {
    return false;
  }
  return true;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
