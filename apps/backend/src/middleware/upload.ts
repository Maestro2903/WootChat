import multer from 'multer';
import path from 'path';
import { env } from '../config/env';
import fs from 'fs';

// Ensure upload directory exists
if (!fs.existsSync(env.uploadDir)) {
  fs.mkdirSync(env.uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  },
});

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
