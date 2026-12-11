import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import {
  findLaunchScreen,
  LAUNCH_BACKGROUND,
  LAUNCH_SCREENS,
  launchScreenSize,
} from "@/lib/launch-screens";

// Drawn once at build time: one PNG per screen size in LAUNCH_SCREENS.
export const dynamic = "force-static";
export const dynamicParams = false;

/** Same size as the icon in components/launch-splash.tsx, in CSS pixels. */
const ICON_SIZE = 96;

export function generateStaticParams() {
  return LAUNCH_SCREENS.map((screen) => ({ size: launchScreenSize(screen) }));
}

/** iOS launch screen: the app icon, centred on the manifest's background. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
) {
  const { size } = await params;
  const screen = findLaunchScreen(size);
  if (!screen) return new Response("Not found", { status: 404 });

  const icon = await readFile(
    path.join(process.cwd(), "public/icons/icon-512.png"),
  );
  const iconSize = ICON_SIZE * screen.ratio;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: LAUNCH_BACKGROUND,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a PNG, not the page */}
      <img
        src={`data:image/png;base64,${icon.toString("base64")}`}
        width={iconSize}
        height={iconSize}
        alt=""
      />
    </div>,
    {
      width: screen.width * screen.ratio,
      height: screen.height * screen.ratio,
    },
  );
}
