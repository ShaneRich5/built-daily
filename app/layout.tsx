import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { AuthProvider } from "@/components/auth-provider";
import { LaunchSplash } from "@/components/launch-splash";
import { OnboardingGate } from "@/components/onboarding-gate";
import { PwaSetup } from "@/components/pwa-setup";
import { appleStartupImages } from "@/lib/launch-screens";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: true,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: true,
});

export const metadata: Metadata = {
  title: {
    default: "Built Daily",
    template: "%s · Built Daily",
  },
  description:
    "A simple workout journal focused on consistency and showing up.",
  applicationName: "Built Daily",
  appleWebApp: {
    capable: true,
    title: "Built Daily",
    statusBarStyle: "default",
    // iOS shows these while the app launches instead of a blank white screen.
    startupImage: appleStartupImages(),
  },
  formatDetection: {
    telephone: false,
  },
  // Defaults for link previews (iMessage, Slack). Pages override title and
  // description; on Vercel, Next resolves relative URLs against the
  // production domain.
  openGraph: {
    siteName: "Built Daily",
    type: "website",
    title: "Built Daily",
    description:
      "A simple workout journal focused on consistency and showing up.",
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512 }],
  },
  twitter: { card: "summary" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
    >
      <body
        className={`${geistSans.className} min-h-full bg-background text-foreground text-base leading-normal subpixel-antialiased`}
        suppressHydrationWarning
      >
        <PwaSetup />
        <AuthProvider>
          <LaunchSplash />
          <OnboardingGate />
          <AppShell>{children}</AppShell>
        </AuthProvider>
        <Analytics />
      </body>
    </html>
  );
}
