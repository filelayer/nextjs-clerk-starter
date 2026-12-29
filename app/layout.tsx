import type { Metadata } from "next";
import { Suspense } from "react";
import { ClerkProvider, Show, SignInButton, SignUpButton, UserButton, OrganizationSwitcher } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "Next.js + Clerk + Filelayer starter",
  description: "Private files per Clerk organization, with share links you can revoke and a record of access.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <ClerkProvider>
          <header className="flex items-center justify-between gap-4 border-b border-black/10 px-6 py-3 dark:border-white/15">
            <span className="font-semibold">Files</span>
            <Suspense fallback={null}>
            <div className="flex items-center gap-3">
              <Show when="signed-out">
                <SignInButton />
                <SignUpButton />
              </Show>
              <Show when="signed-in">
                <OrganizationSwitcher hidePersonal afterSelectOrganizationUrl="/" afterCreateOrganizationUrl="/" />
                <UserButton />
              </Show>
            </div>
            </Suspense>
          </header>
          <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
            {/* The pages read the session, so they render on request, inside Suspense. */}
            <Suspense fallback={<p className="text-sm opacity-70">Loading...</p>}>{children}</Suspense>
          </main>
        </ClerkProvider>
      </body>
    </html>
  );
}
