import { tmpdir } from 'node:os';
import { BYTE_UNITS } from '@Constants/size.constant';
import { DRIVE_TEMPLATE_TAGS } from '@Constants/drive-template.constant';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

export const PROJECT_ROOT_FOLDER_NAME = DRIVE_TEMPLATE_TAGS.PROJECT_NAME;
export const APARTMENTS_FOLDER_NAME = 'דיירים';

export const MAX_FOLDER_DEPTH = 10;

export const PURCHASING_FOLDERS = {
  CACHE_TTL_MS: 5 * 60 * 1000,
  EQUIPMENT_NAME: /רכש ציוד/,
  ORDERS_NAME: /^הזמנות רכש(?! ציוד)/,
} as const;

export const APARTMENT_DOCUMENTS = {
  CACHE_TTL_MS: 5 * 60 * 1000,
  CONCURRENCY: 5,
} as const;

export const UPLOAD_LIMITS = {
  FIELD_NAME: 'files',
  MAX_FILES: 20,
  MAX_FILE_SIZE_BYTES: 250 * BYTE_UNITS.MEGABYTE,
} as const;

export const UPLOAD_OPTIONS: MulterOptions = {
  dest: tmpdir(),
  limits: { fileSize: UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES },
};

export const FOLDER_CONTENT_STATUS = {
  EMPTY: 'empty',
  UNKNOWN: 'unknown',
  HAS_CONTENT: 'has_content',
} as const;

export type FolderContentStatusType =
  (typeof FOLDER_CONTENT_STATUS)[keyof typeof FOLDER_CONTENT_STATUS];

export const PROJECT_DRIVE_ERROR_CODES = {
  NOT_PROVISIONED: 'PROJECT_DRIVE_NOT_PROVISIONED',
  APARTMENT_REPAIR_REQUIRED: 'APARTMENT_DRIVE_REPAIR_REQUIRED',
  AUTHENTICATION_FAILED: 'DRIVE_AUTHENTICATION_FAILED',
} as const;

export const DRIVE_PROVISIONING_MODE = {
  AUTOMATIC: 'automatic',
  COMPLETE_TEMPLATE: 'complete_template',
} as const;

export type DriveProvisioningModeType =
  (typeof DRIVE_PROVISIONING_MODE)[keyof typeof DRIVE_PROVISIONING_MODE];
