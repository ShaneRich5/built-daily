/**
 * iOS launch screens ("startup images") for the installed app.
 *
 * Android builds its splash screen from the manifest's icon and background
 * colour, but iOS shows a plain white screen on launch unless the page lists
 * an image for the exact screen size of the device. Each image is drawn by
 * app/launch-screen/[size]/route.tsx at build time, in the same layout as
 * components/launch-splash.tsx so one hands over to the other without a jump.
 */

export const LAUNCH_SCREEN_PATH = "/launch-screen";

/** Matches the manifest's background_color. */
export const LAUNCH_BACKGROUND = "#fafafa";

/** A screen size in CSS pixels, and how many device pixels make up each one. */
export type LaunchScreen = {
  width: number;
  height: number;
  ratio: number;
};

/** Portrait screens of the iPhones and iPads that can install a web app. */
export const LAUNCH_SCREENS: readonly LaunchScreen[] = [
  // iPhones
  { width: 440, height: 956, ratio: 3 }, // 16 Pro Max, 17 Pro Max
  { width: 402, height: 874, ratio: 3 }, // 16 Pro, 17, 17 Pro
  { width: 430, height: 932, ratio: 3 }, // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  { width: 393, height: 852, ratio: 3 }, // 14 Pro, 15, 15 Pro, 16
  { width: 428, height: 926, ratio: 3 }, // 12/13 Pro Max, 14 Plus
  { width: 390, height: 844, ratio: 3 }, // 12, 13, 14, 16e
  { width: 375, height: 812, ratio: 3 }, // X, XS, 11 Pro, 12/13 mini
  { width: 414, height: 896, ratio: 3 }, // XS Max, 11 Pro Max
  { width: 414, height: 896, ratio: 2 }, // XR, 11
  { width: 414, height: 736, ratio: 3 }, // 6/7/8 Plus
  { width: 375, height: 667, ratio: 2 }, // 6/7/8, SE (2nd and 3rd gen)
  { width: 320, height: 568, ratio: 2 }, // SE (1st gen)
  // iPads
  { width: 1032, height: 1376, ratio: 2 }, // Pro 13" (M4)
  { width: 1024, height: 1366, ratio: 2 }, // Pro 12.9", Air 13"
  { width: 834, height: 1210, ratio: 2 }, // Pro 11" (M4)
  { width: 834, height: 1194, ratio: 2 }, // Pro 11", Air 11"
  { width: 820, height: 1180, ratio: 2 }, // Air 10.9", iPad 10th gen
  { width: 834, height: 1112, ratio: 2 }, // Air 10.5"
  { width: 810, height: 1080, ratio: 2 }, // iPad 10.2"
  { width: 768, height: 1024, ratio: 2 }, // iPad 9.7", mini 5
  { width: 744, height: 1133, ratio: 2 }, // mini 6 and later
];

/** The image's size in device pixels, e.g. "1320x2868". Also its URL segment. */
export function launchScreenSize(screen: LaunchScreen): string {
  return `${screen.width * screen.ratio}x${screen.height * screen.ratio}`;
}

export function findLaunchScreen(size: string): LaunchScreen | undefined {
  return LAUNCH_SCREENS.find((screen) => launchScreenSize(screen) === size);
}

/** The media query iOS matches against the device to pick an image. */
export function launchScreenMedia(screen: LaunchScreen): string {
  return (
    `(device-width: ${screen.width}px) and (device-height: ${screen.height}px)` +
    ` and (-webkit-device-pixel-ratio: ${screen.ratio}) and (orientation: portrait)`
  );
}

/** For `metadata.appleWebApp.startupImage`. */
export function appleStartupImages(): { url: string; media: string }[] {
  return LAUNCH_SCREENS.map((screen) => ({
    url: `${LAUNCH_SCREEN_PATH}/${launchScreenSize(screen)}`,
    media: launchScreenMedia(screen),
  }));
}
