import { NextResponse } from "next/server";
export function middleware(request) {
  if (!request.cookies.has("openlearn_session")) {
    const url = new URL(
      request.nextUrl.pathname.startsWith("/dashboard/admin")
        ? "/admin/login"
        : "/login",
      request.url,
    );
    url.searchParams.set(
      "next",
      request.nextUrl.pathname + request.nextUrl.search,
    );
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}
export const config = { matcher: ["/dashboard/:path*"] };
