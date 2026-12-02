import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STARTUP_IMAGE_ASSETS, STARTUP_LOADING_ASSET } from "../src/startupImages";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("startup image manifest", () => {
  it("contains every image required by the current project start flow", () => {
    expect(new Set(STARTUP_IMAGE_ASSETS).size).toBe(STARTUP_IMAGE_ASSETS.length);
    expect(STARTUP_IMAGE_ASSETS).toHaveLength(49);
    expect(STARTUP_IMAGE_ASSETS[0]).toBe(STARTUP_LOADING_ASSET);
    expect(STARTUP_LOADING_ASSET).toBe("Ladebildschirm.webp");
    expect(STARTUP_IMAGE_ASSETS).toEqual(expect.arrayContaining([
      "Ladebildschirm.webp",
      "einmaleins-icon.svg",
      "10.webp",
      "50.webp",
      "100.webp",
      "200.webp",
      "10000.webp",
      "Querformathinweis.webp",
      "Background.webp",
      "Alien.webp",
      "P1.webp",
      "P15.webp",
      "P16.webp",
      "M1.webp",
      "M16.webp",
      "Stern1.webp",
      "Stern3.webp",
      "RahmenB.webp",
      "RahmenS.webp",
      "RahmenG.webp",
      "Tablet3.webp"
    ]));

    for (const asset of STARTUP_IMAGE_ASSETS) {
      expect(existsSync(resolve(projectRoot, "public", asset))).toBe(true);
    }
  });
});
