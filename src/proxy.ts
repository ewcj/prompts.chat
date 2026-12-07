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

  // CDN-cache public pages for anonymous traffic. Search engines crawl
  // thousands of prompt pages; without this every hit runs a full server
  // render. Next.js forces `Cache-Control: private, no-cache` on dynamic
  // pages, so use Vercel-CDN-Cache-Control, which the Vercel edge honors
  // separately. `Vary: Cookie` keeps logged-in renders in their own cache
  // entries; requests carrying a session cookie get no CDN cache headers
  // and always render fresh.
  if (request.method === "GET" && !hasSessionCookie(request)) {
    if (isCacheablePublicPath(pathname)) {
      response.headers.set(
        "Vercel-CDN-Cache-Control",
        "public, s-maxage=600, stale-while-revalidate=86400"
      );
      response.headers.append("Vary", "Cookie");
    } else if (isCacheablePublicApi(pathname)) {
      response.headers.set(
        "Vercel-CDN-Cache-Control",
        "public, s-maxage=300, stale-while-revalidate=3600"
      );
      response.headers.append("Vary", "Cookie");
    }
  }

  return response;
}

function isCacheablePublicApi(pathname: string): boolean {
  return (
    pathname === "/api/prompts" ||
    /^\/api\/prompts\/[^/]+$/.test(pathname) ||
    pathname === "/api/categories" ||
    pathname === "/api/tags"
  );
}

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
