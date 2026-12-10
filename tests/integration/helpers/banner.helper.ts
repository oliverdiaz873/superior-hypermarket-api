import fs from "fs";
import path from "path";
import { BannerModel } from "../../../src/modules/banners/models/banner.model";
import type { BannerData } from "../../../src/types";

const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x28, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP"),
  Buffer.alloc(8),
]);

export const writeBannerImage = (storageDir: string, key: string, content: Buffer = WEBP): void => {
  const filePath = path.join(storageDir, ...key.split("/"));
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
};

export const createTestBanner = async (
  overrides: Partial<BannerData> & { imageDesktopKey?: string } = {},
): Promise<BannerData> => {
  const { id: _id, ...rest } = overrides;
  const banner = await BannerModel.create({
    name: "Banner test",
    imageDesktopKey: "banners/pending/test-desktop.webp",
    altText: "Texto alternativo",
    position: 0,
    isActive: true,
    ...rest,
  });
  return banner.toJSON() as unknown as BannerData;
};
