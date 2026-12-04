import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { updateSession } from "./lib/supabase/middleware";

const intl = createIntlMiddleware(routing);

/** Paths that are not localized: API routes, the auth callback and the English-only admin area. */
function isUnlocalized(pathname: string) {
  return /^\/(api|admin|auth)(\/|$)/.test(pathname);
}

/** Admin pages that need a signed-in user (the role check happens in the admin layout). */
function needsStaffLogin(pathname: string) {
  return /^\/admin(\/|$)/.test(pathname) && !/^\/admin\/login\/?$/.test(pathname);
}

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Locale routing (redirects / rewrites) for storefront pages, passthrough elsewhere.
  const response = isUnlocalized(pathname) ? NextResponse.next({ request }) : intl(request);

  // Refresh the Supabase session on every page and API request, writing cookies onto the same response.
  const user = await updateSession(request, response);

  if (!user && needsStaffLogin(pathname)) {
    const login = NextResponse.redirect(new URL("/admin/login", request.url));
    // Keep any refreshed/cleared auth cookies.
    response.cookies.getAll().forEach((c) => login.cookies.set(c));
    return login;
  }
  return response;
}

export const config = {
  // Skip Next internals and files with an extension (images, fonts, favicon...).
  matcher: ["/((?!_next|_vercel|.*\\..*).*)"],
};
