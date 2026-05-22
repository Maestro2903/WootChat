import multer from 'multer';
import path from 'path';
import { env } from '../config/env';
import fs from 'fs';

const storage = multer.memoryStorage();

const fileFilter = (_req: Express.Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const allowedCSV = ['text/csv', 'application/vnd.ms-excel', 'text/plain'];
  const allowedMedia = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

  if (file.fieldname === 'csv' && allowedCSV.includes(file.mimetype)) {
    cb(null, true);
  } else if (file.fieldname === 'media' && allowedMedia.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type: ${file.mimetype} for field ${file.fieldname}`));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.maxFileSizeMB * 1024 * 1024,
  },
});
