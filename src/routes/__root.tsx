import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from "@/integrations/supabase/client";
import { registerPushWorker } from "@/lib/pwa";
// Eager import zorgt dat de `beforeinstallprompt`-listener al klaarstaat
// vóórdat React de eerste route mount — anders mist Chrome het event en
// werkt de "Installeren"-knop nooit.
import "@/lib/install-prompt";
import { Toaster } from "@/components/ui/sonner";
import { isMisconfiguredFork } from "@/lib/fork-guard";
import { ForkMisconfigScreen } from "@/components/fork-misconfig-screen";


function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold">404</h1>
        <p className="mt-2 text-muted-foreground">Deze pagina bestaat niet.</p>
        <a href="/" className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Naar de chats</a>
      </div>
    </div>
  );
}

function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|Loading chunk|Importing a module script failed|ChunkLoadError/i.test(msg);
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    // Stale-bundle na deploy: probeer eenmaal automatisch te herladen.
    if (typeof window !== "undefined" && isChunkLoadError(error)) {
      const key = "valvora:chunk-reload";
      const last = Number(sessionStorage.getItem(key) ?? 0);
      if (Date.now() - last > 10_000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    }
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Er ging iets mis</h1>
        <p className="mt-2 text-sm text-muted-foreground">Probeer het opnieuw of ga terug naar de chats.</p>
        <div className="mt-6 flex gap-2 justify-center">
          <button onClick={() => { if (typeof window !== "undefined") window.location.reload(); else { router.invalidate(); reset(); } }} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Opnieuw</button>
          <a href="/" className="rounded-md border px-4 py-2 text-sm">Naar de chats</a>
        </div>
      </div>
    </div>
  );
}


export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0E1B2A" },
      { title: "valvora — versleuteld · besloten" },
      { name: "description", content: "valvora — end-to-end versleutelde chat voor je eigen kring." },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { property: "og:title", content: "valvora" },
      { name: "twitter:title", content: "valvora" },
      { property: "og:description", content: "End-to-end versleutelde chat voor je eigen kring." },
      { name: "twitter:description", content: "End-to-end versleutelde chat voor je eigen kring." },
      { property: "og:image", content: "https://valvora.nl/__l5e/assets-v1/80742bff-3a62-4a01-b29c-83c25fe80521/valvora-og.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "valvora — versleuteld · besloten" },
      { name: "twitter:image", content: "https://valvora.nl/__l5e/assets-v1/80742bff-3a62-4a01-b29c-83c25fe80521/valvora-og.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "valvora" },
      { property: "og:url", content: "https://valvora.nl" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/svg+xml", href: "/valvora-icon.svg" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icon-192.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/icon-512.png" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
      { rel: "canonical", href: "https://valvora.nl" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://valvora.nl/#organization",
              name: "valvora",
              url: "https://valvora.nl",
              logo: "https://valvora.nl/icon-512.png",
              description: "valvora biedt end-to-end versleutelde chat voor besloten kringen.",
            },
            {
              "@type": "WebSite",
              "@id": "https://valvora.nl/#website",
              name: "valvora",
              url: "https://valvora.nl",
              description: "End-to-end versleutelde chat voor je eigen kring.",
              inLanguage: "nl",
              publisher: { "@id": "https://valvora.nl/#organization" },
            },
          ],
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="nl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const blocked = isMisconfiguredFork();

  useEffect(() => {
    if (blocked) return;
    void registerPushWorker();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [queryClient, blocked]);

  if (blocked) return <ForkMisconfigScreen />;

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}


