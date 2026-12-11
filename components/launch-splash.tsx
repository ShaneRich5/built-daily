"use client";

import Image from "next/image";
import { useAuth } from "@/components/auth-provider";
import { LAUNCH_BACKGROUND } from "@/lib/launch-screens";
import { cn } from "@/lib/utils";

/**
 * Covers the screen while the installed app starts, so it never opens on a
 * blank page. It's in the server HTML, so it shows on the first paint, and
 * fades out once sign-in has been checked and the page can show itself.
 *
 * Only the installed app (display-mode: standalone) shows it; in a browser
 * tab, pages load with their own skeletons as before. Laid out like the iOS
 * launch screens (app/launch-screen/[size]/route.tsx) so they hand over
 * without a jump. The `launch-splash` class (globals.css) hides it after a
 * few seconds even if the app never starts.
 */
export function LaunchSplash() {
  const { loading } = useAuth();

  return (
    <div
      role="status"
      aria-hidden={!loading}
      style={{ backgroundColor: LAUNCH_BACKGROUND }}
      className={cn(
        "launch-splash fixed inset-0 z-[100] hidden items-center justify-center transition-[opacity,visibility] duration-300 [@media(display-mode:standalone)]:flex",
        !loading && "pointer-events-none invisible opacity-0",
      )}
    >
      {/* The icon sits dead centre, like the launch screen; the name hangs below it. */}
      <div className="relative">
        <Image
          src="/icons/icon-192.png"
          alt=""
          width={96}
          height={96}
          priority
          className="motion-safe:animate-pulse"
        />
        <p className="absolute top-full left-1/2 mt-4 -translate-x-1/2 text-[17px] font-semibold whitespace-nowrap text-zinc-900">
          Built Daily
        </p>
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
