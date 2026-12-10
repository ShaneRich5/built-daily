import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import {
  appleStartupImages,
  findLaunchScreen,
  LAUNCH_BACKGROUND,
  LAUNCH_SCREEN_PATH,
  LAUNCH_SCREENS,
  launchScreenMedia,
  launchScreenSize,
} from "./launch-screens";

describe("iOS launch screens", () => {
  it("names each image by its size in device pixels", () => {
    expect(launchScreenSize({ width: 440, height: 956, ratio: 3 })).toBe(
      "1320x2868",
    );
    expect(findLaunchScreen("1320x2868")).toEqual({
      width: 440,
      height: 956,
      ratio: 3,
    });
    expect(findLaunchScreen("1x1")).toBeUndefined();
  });

  it("gives every screen its own image", () => {
    const sizes = LAUNCH_SCREENS.map(launchScreenSize);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it("matches the device exactly, in portrait", () => {
    expect(launchScreenMedia({ width: 375, height: 667, ratio: 2 })).toBe(
      "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
    );
  });

  it("lists one startup image per screen", () => {
    const images = appleStartupImages();
    expect(images).toHaveLength(LAUNCH_SCREENS.length);
    for (const image of images) {
      expect(image.url.startsWith(`${LAUNCH_SCREEN_PATH}/`)).toBe(true);
    }
  });

  it("uses the manifest's background, like Android's splash screen", () => {
    expect(manifest().background_color).toBe(LAUNCH_BACKGROUND);
  });
});
