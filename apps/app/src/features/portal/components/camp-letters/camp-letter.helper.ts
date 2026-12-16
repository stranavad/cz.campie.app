import { CAMP_LETTER_ERROR_CODES, CAMP_LETTER_MAX_PHOTO_BYTES, type WriterCampLetter } from '@repo/schema/camp-letters';
import { FILE_ERROR_CODES } from '@repo/schema/files';
import { errorResponseSchema, REQUEST_LIMIT_ERROR_CODES } from '@repo/schema/shared';

import { HttpError } from '@/lib/api';

const MAX_PHOTO_EDGE_PX = 1600;
const JPEG_QUALITY = 0.85;

const DAY_FORMATTER = new Intl.DateTimeFormat('cs-CZ', {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
});

const KNOWN_API_FAILURE_CODES = [
  ...CAMP_LETTER_ERROR_CODES,
  ...FILE_ERROR_CODES,
  ...REQUEST_LIMIT_ERROR_CODES,
] as const;

type KnownApiFailureCode = (typeof KNOWN_API_FAILURE_CODES)[number];

const KNOWN_API_FAILURE_SET: ReadonlySet<string> = new Set(KNOWN_API_FAILURE_CODES);

export type CampLetterFailureKey =
  | KnownApiFailureCode
  | 'camp_letter_body_required'
  | 'camp_letter_body_too_many_lines'
  | 'camp_letter_recipient_invalid'
  | 'camp_letter_sender_invalid'
  | 'camp_letter_email_invalid'
  | 'unexpected';

/**
 * Thrown when a newly created Camp letter succeeded on the server, but uploading its back-side photo
 * failed; carries the saved letter so retrying updates it instead of hitting a duplicate-day conflict.
 */
export class CampLetterPhotoUploadError extends Error {
  readonly savedLetter: WriterCampLetter;

  constructor(savedLetter: WriterCampLetter, cause: unknown) {
    super('Camp letter photo upload failed', { cause });
    this.name = 'CampLetterPhotoUploadError';
    this.savedLetter = savedLetter;
  }
}

/**
 * Format a YYYY-MM-DD calendar date as a short Czech weekday and day, e.g. "Út 7. 7.".
 * @param date YYYY-MM-DD calendar date
 */
export function formatCzechWeekdayDate(date: string): string {
  const parts = date.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return date;
  }

  const raw = DAY_FORMATTER.format(new Date(Date.UTC(year, month - 1, day)));

  return raw.length === 0 ? date : `${raw.charAt(0).toUpperCase()}${raw.slice(1)}`;
}

/**
 * Map a single form field name and optional validation code to a `portal:campLetters.failure.*` key.
 * @param field top-level field name
 * @param code optional Zod/API error code
 */
export function campLetterFieldFailureKey(
  field: string | number | symbol | undefined,
  code?: string,
): CampLetterFailureKey {
  if (code === 'camp_letter_body_required' || code === 'camp_letter_body_too_many_lines') {
    return code;
  }

  if (typeof field !== 'string') {
    return 'unexpected';
  }

  switch (field) {
    case 'targetDeliveryDate':
      return 'camp_letter_date_invalid';
    case 'recipientTitle':
      return 'camp_letter_recipient_invalid';
    case 'body':
      return 'camp_letter_body_required';
    case 'senderName':
      return 'camp_letter_sender_invalid';
    case 'writerEmail':
      return 'camp_letter_email_invalid';
    default:
      return 'unexpected';
  }
}

/**
 * Map an API or upload error to a translation key under `portal:campLetters.failure.*`.
 * @param error thrown error
 */
export function campLetterFailureKey(error: unknown): CampLetterFailureKey {
  const target = error instanceof CampLetterPhotoUploadError ? error.cause : error;

  if (target instanceof HttpError) {
    if (target.code !== undefined && isKnownApiFailureCode(target.code)) {
      return target.code;
    }

    const parsed = errorResponseSchema.safeParse(target.details);
    const firstField = parsed.success ? parsed.data.fields?.[0] : undefined;

    if (firstField !== undefined) {
      return campLetterFieldFailureKey(firstField.path[0], firstField.code);
    }
  }

  return 'unexpected';
}

function isKnownApiFailureCode(code: string): code is KnownApiFailureCode {
  return KNOWN_API_FAILURE_SET.has(code);
}

/**
 * Resize and JPEG-compress a phone photo in the browser while respecting EXIF orientation so the
 * uploaded back-side postcard photo stays crisp, properly oriented, and well under 10 MiB.
 * @param file picked image file
 * @returns compressed JPEG file, or null if the image could not be decoded or stays over 10 MiB
 */
export async function prepareCampLetterPhoto(file: File): Promise<File | null> {
  if (typeof document === 'undefined') {
    return file.size <= CAMP_LETTER_MAX_PHOTO_BYTES ? file : null;
  }

  try {
    const drawable = await decodeOrientedImage(file);

    try {
      const { width, height } = scaledDimensions(drawable.width, drawable.height, MAX_PHOTO_EDGE_PX);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext('2d');

      if (context === null) {
        return file.size <= CAMP_LETTER_MAX_PHOTO_BYTES ? file : null;
      }

      context.drawImage(drawable.source, 0, 0, width, height);

      const blob = await canvasToJpeg(canvas, JPEG_QUALITY);

      if (blob === null || blob.size > CAMP_LETTER_MAX_PHOTO_BYTES) {
        return null;
      }

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'fotka';

      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } finally {
      drawable.close();
    }
  } catch {
    return file.size <= CAMP_LETTER_MAX_PHOTO_BYTES ? file : null;
  }
}

interface DecodedImage {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly close: () => void;
}

async function decodeOrientedImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });

    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await loadHtmlImage(objectUrl);

    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image decode failed'));
    image.src = src;
  });
}

function scaledDimensions(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height);

  if (longest <= maxEdge || longest === 0) {
    return { width: Math.max(1, width), height: Math.max(1, height) };
  }

  const ratio = maxEdge / longest;

  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}
