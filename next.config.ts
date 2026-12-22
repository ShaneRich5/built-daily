import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security-headers";

const nextConfig: NextConfig = {
  // Dev-only badge. Bottom-left covered the workout screen's "More actions" button.
  devIndicators: { position: "bottom-right" },
  // The service worker must never be served stale, or fixes to it can't reach installed apps.
  async headers() {
    return [
      // Baseline security headers on every page and API route.
      { source: "/:path*", headers: [...SECURITY_HEADERS] },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
        ],
      },
    ];
  },
  transpilePackages: [
    "@musclemap/react",
    "@musclemap/core",
    "@musclemap/assets",
  ],
  webpack: (config) => {
    // @vercel/flags-core (Vercel Flags) optionally imports @vercel/flags-definitions
    // (bundled flag definitions from `vercel flags prepare`) and handles it being
    // missing. Turbopack skips it; webpack warns. Silence only that warning.
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      {
        module: /@vercel[\\/]flags-core/,
        message: /@vercel\/flags-definitions/,
      },
    ];
    return config;
  },
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "devcore-studios",

  project: "built-daily",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Uncomment to route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  // tunnelRoute: "/monitoring",

  webpack: {
    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,

    // Tree-shaking options for reducing bundle size
    treeshake: {
      // Automatically tree-shake Sentry logger statements to reduce bundle size
      removeDebugLogging: true,
    },
  },
});
