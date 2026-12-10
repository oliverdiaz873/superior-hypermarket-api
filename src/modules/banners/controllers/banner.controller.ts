import { Request, Response, NextFunction } from "express";
import * as bannerService from "../services/banner.service";

export const getPublished = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const banners = await bannerService.getPublished(req.query.lang);
    res.json({ success: true, data: banners });
  } catch (error) {
    next(error);
  }
};

export const listAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const banners = await bannerService.getAll();
    res.json({ success: true, data: banners });
  } catch (error) {
    next(error);
  }
};

export const getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const banner = await bannerService.getById(req.params.id as string);
    res.json({ success: true, data: banner });
  } catch (error) {
    next(error);
  }
};

export const create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const banner = await bannerService.create(req.body, req.user?.id);
    res.status(201).json({ success: true, data: banner });
  } catch (error) {
    next(error);
  }
};

export const update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const banner = await bannerService.update(req.params.id as string, req.body, req.user?.id);
    res.json({ success: true, data: banner });
  } catch (error) {
    next(error);
  }
};

export const reorder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await bannerService.reorder(req.body?.ids, req.user?.id);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await bannerService.remove(req.params.id as string, req.user?.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};
