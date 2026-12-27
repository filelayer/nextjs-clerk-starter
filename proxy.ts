import { clerkMiddleware } from "@clerk/nextjs/server";

// Clerk reads the session on every request. No route is blocked here: Filelayer's
// handler refuses a request without a signed-in user in an organization (401), and a
// share link is opened by anyone holding it, by design.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Everything except Next.js internals, static files and the cleanup route,
    // which checks its own secret (CRON_SECRET) and must be reached by the scheduler.
    "/((?!_next|api/cron/filelayer-jobs|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api(?!/cron/filelayer-jobs)|trpc)(.*)",
  ],
};
