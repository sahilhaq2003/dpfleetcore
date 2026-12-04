declare module 'multer' {
  import type { RequestHandler } from 'express';
  interface MulterFile {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }
  interface MulterInstance {
    single(fieldName: string): RequestHandler;
    /** Several named file fields (e.g. one "file" and up to N "files"). */
    fields(fields: ReadonlyArray<{ name: string; maxCount?: number }>): RequestHandler;
  }
  interface MulterFactory {
    (options?: { storage?: unknown; limits?: { fileSize?: number } }): MulterInstance;
    memoryStorage(): unknown;
  }
  const multer: MulterFactory;
  export default multer;
}

declare global {
  namespace Express {
    interface Request {
      file?: {
        fieldname: string;
        originalname: string;
        encoding: string;
        mimetype: string;
        size: number;
        buffer: Buffer;
      };
    }
  }
}
