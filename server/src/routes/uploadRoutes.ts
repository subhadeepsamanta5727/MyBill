import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import {
  isCloudinaryConfigured,
  uploadCompressedImageToCloudinary,
} from '../services/cloudinaryService.js';

export const uploadRouter = Router();

const uploadBillImageSchema = z.object({
  imageDataUrl: z.string().min(20, 'Image data URL is required'),
});

uploadRouter.get('/cloudinary-status', requireAuth, (_req, res) => {
  res.json({
    configured: isCloudinaryConfigured(),
    folder: env.cloudinary.folder,
  });
});

uploadRouter.post('/bill-image', requireAuth, async (req, res, next) => {
  try {
    const { imageDataUrl } = uploadBillImageSchema.parse(req.body);
    const uploaded = await uploadCompressedImageToCloudinary(imageDataUrl);
    res.status(201).json(uploaded);
  } catch (err) {
    next(err);
  }
});
