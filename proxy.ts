import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// UX only: sends signed-out visitors to the sign-in modal on the landing page. The real access rules are in
// the Convex functions, which check the token on every call.
const isPrivate = createRouteMatcher(["/tools(.*)", "/listings(.*)", "/requests(.*)", "/incoming(.*)", "/admin(.*)"]);

// Content-Security-Policy: Clerk builds the directives its sign-in needs; we add the
// Convex client's HTTP and WebSocket origins. Everything else is same-origin only.
const convex = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
const csp = {
  directives: {
    "connect-src": convex ? [convex, convex.replace(/^http/, "ws")] : [],
    "img-src": ["data:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  },
};

export default clerkMiddleware(async (auth, req) => {
  if (!isPrivate(req)) return;
  const { userId } = await auth();
  if (userId) return;
  const url = new URL("/", req.url);
  url.search = new URLSearchParams({ auth: "sign-in", next: req.nextUrl.pathname + req.nextUrl.search }).toString();
  return NextResponse.redirect(url);
}, { contentSecurityPolicy: csp });

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
