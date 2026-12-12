import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "hh_session";
const PUBLIC_PATHS = ["/", "/login", "/register"];

/**
 * Fast, optimistic gate: requests without a session cookie are sent to the
 * login page. Real authorization happens on the server for every page and
 * action (the cookie is verified and the user re-checked in the database).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/invite/");
  if (isPublic || request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico|webp)$).*)"],
};
