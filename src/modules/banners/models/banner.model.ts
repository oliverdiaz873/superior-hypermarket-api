import { Schema, model } from "mongoose";
import { toJSONOptions } from "../../../shared/utils/mongo";
import { softDeletePlugin, type SoftDeleteModel } from "../../../shared/plugins/soft-delete.plugin";
import type { BannerTranslations } from "../../../types";

export interface IBanner {
  id: string;
  name: string;
  imageDesktopKey: string;
  imageMobileKey?: string;
  altText: string;
  linkUrl?: string;
  position: number;
  isActive: boolean;
  startDate?: Date;
  endDate?: Date;
  translations?: BannerTranslations;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const bannerTranslationEmbed = new Schema<{ altText?: string }>(
  { altText: { type: String, trim: true } },
  { _id: false },
);

const bannerTranslationsEmbed = new Schema<BannerTranslations>(
  { en: { type: bannerTranslationEmbed } },
  { _id: false },
);

const bannerSchema = new Schema<IBanner>(
  {
    name: { type: String, required: true, trim: true },
    imageDesktopKey: { type: String, required: true },
    imageMobileKey: { type: String, trim: true },
    altText: { type: String, required: true, trim: true },
    linkUrl: { type: String, trim: true },
    position: { type: Number, required: true, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
    startDate: { type: Date },
    endDate: { type: Date },
    translations: { type: bannerTranslationsEmbed },
  },
  { timestamps: true, toJSON: toJSONOptions },
);

bannerSchema.index({ isActive: 1, position: 1, startDate: 1, endDate: 1 });
bannerSchema.index({ position: 1, createdAt: 1 });
bannerSchema.plugin(softDeletePlugin);

export const BannerModel = model<IBanner, SoftDeleteModel<IBanner>>("Banner", bannerSchema);
