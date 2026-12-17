import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open as openFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { pipeline, Readable, Transform, type TransformCallback } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { pipeline as pipelineAsync } from 'node:stream/promises';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import {
  FILE_CONTENT_TYPES,
  MAX_FILE_BYTES,
  MAX_FULL_EXPORT_BYTES,
  UPLOAD_CONTENT_TYPES,
  XLSX_CONTENT_TYPE,
  ZIP_CONTENT_TYPE,
  type FileContentType,
  type FileLink,
} from '@repo/schema/files';
import { LOGO_CONTENT_TYPES, MAX_LOGO_BYTES } from '@repo/schema/organisations';

import { FileRepository } from '../../repositories/files/file/file.repository.ts';
import { UnitOfWork } from '../database/unit-of-work.ts';
import { encryptedStreamLength, type OrganisationCipher } from '../encryption/cipher.ts';
import { EncryptionService } from '../encryption/encryption.service.ts';
import { JobQueue } from '../jobs/job-queue.ts';
import { Clock } from '../ports/clock/clock.port.ts';
import { FileStorage } from '../ports/file-storage/file-storage.port.ts';
import { KeyProvider } from '../ports/key-provider/key-provider.port.ts';
import { deleteStoredFileJob } from './delete-stored-file.job.ts';
import { downloadLinkKey, readDownloadToken, signDownloadToken } from './download-token.ts';
import { uploadRejected, type FileUpload } from './file-upload.ts';
import { withoutMetadata, type ImageContentType } from './image-metadata.ts';
import { objectKey } from './object-key.ts';

// How each allowed type begins, as bytes at offsets, and the names it may carry. The content decides; the name
// only has to agree.
const FILE_TYPES: Record<
  FileContentType,
  {
    readonly signatures: readonly (readonly (readonly [offset: number, bytes: Buffer])[])[];
    readonly extensions: readonly string[];
  }
> = {
  'application/pdf': { signatures: [[[0, Buffer.from('%PDF-')]]], extensions: ['.pdf'] },
  'image/jpeg': { signatures: [[[0, Buffer.from('ffd8ff', 'hex')]]], extensions: ['.jpg', '.jpeg'] },
  'image/png': { signatures: [[[0, Buffer.from('89504e470d0a1a0a', 'hex')]]], extensions: ['.png'] },
  // A RIFF container holding a WebP image.
  'image/webp': {
    signatures: [
      [
        [0, Buffer.from('RIFF')],
        [8, Buffer.from('WEBP')],
      ],
    ],
    extensions: ['.webp'],
  },
  [XLSX_CONTENT_TYPE]: { signatures: [[[0, Buffer.from('504b0304', 'hex')]]], extensions: ['.xlsx'] },
  // A ZIP archive with entries (local file header) or an empty ZIP archive (end-of-central-directory).
  [ZIP_CONTENT_TYPE]: {
    signatures: [[[0, Buffer.from('504b0304', 'hex')]], [[0, Buffer.from('504b0506', 'hex')]]],
    extensions: ['.zip'],
  },
};

// Maximum prefix length needed to verify any allowed file type's magic bytes.
const SIGNATURE_PREFIX_BYTES = 16;

// A readable stream to store encrypted without buffering the entire file in memory.
export interface StreamFileInput {
  readonly name: string;
  readonly contentType: FileContentType;
  readonly stream: Readable;
}

// A local file on disk to stream-encrypt and upload outside any database transaction.
export interface LocalFileInput {
  readonly name: string;
  readonly contentType: FileContentType;
  readonly path: string;
}

export interface StoreStreamLimits {
  readonly allow?: readonly FileContentType[];
  readonly maxBytes?: number;
}

// What a feature narrows an upload to, such as a logo to small images.
export interface StoreLimits {
  readonly allow?: readonly FileContentType[];
  readonly maxBytes?: number;
  // An image published to everyone is stored without its metadata (location, camera, author), and only
  // when it is built like the image its first bytes claim.
  readonly stripMetadata?: boolean;
}

// An Organisation's or a Camp's logo: shown on every public page and in every document, so a small image
// published without what its maker's program or phone wrote into it.
export const LOGO_LIMITS: StoreLimits = { allow: LOGO_CONTENT_TYPES, maxBytes: MAX_LOGO_BYTES, stripMetadata: true };

// Long enough to open a file on a slow phone, short enough that a forwarded or logged link soon dies.
const LINK_LIFETIME_MS = 5 * 60 * 1000;

// A file on its way out: its plaintext, streamed, and what the response needs to present it.
export interface FileDownload {
  readonly id: string;
  readonly contentType: FileContentType;
  readonly name: string;
  readonly size: number;
  // Errors on a wrong key or altered ciphertext, possibly after some verified bytes.
  readonly content: Readable;
}

// The one way files enter and leave the platform: storage holds only ciphertext under the Organisation's
// key, and a file is read back only through a short-lived download link.
@Injectable()
export class FileService {
  private readonly logger = new Logger(FileService.name);

  constructor(
    private readonly files: FileRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly encryption: EncryptionService,
    private readonly storage: FileStorage,
    private readonly keyProvider: KeyProvider,
    private readonly clock: Clock,
    private readonly jobs: JobQueue,
  ) {}

  /**
   * Store an uploaded file encrypted with the current Organisation's key.
   * @param upload the file as uploaded
   * @param limits the types a feature takes and its size limit, narrower than every upload's
   * @throws {BadRequestException} when the content is not an allowed type, or the name says otherwise
   * @throws {PayloadTooLargeException} when the file is over the size limit
   */
  public async store(upload: FileUpload, limits: StoreLimits = {}): Promise<string> {
    const { allow = UPLOAD_CONTENT_TYPES, maxBytes = MAX_FILE_BYTES, stripMetadata = false } = limits;
    const contentType = contentTypeOf(upload);

    if (contentType === null || !allow.includes(contentType)) {
      throw uploadRejected('file_type_not_allowed');
    }

    if (upload.bytes.length > maxBytes) {
      throw uploadRejected('file_too_large');
    }

    const bytes = stripMetadata ? publishable(contentType, upload.bytes) : upload.bytes;

    if (bytes === null) {
      throw uploadRejected('file_type_not_allowed');
    }

    const cipher = await this.encryption.cipher();

    const file = await this.files.create({
      contentType,
      name: cipher.encrypt(upload.name),
      size: bytes.length,
    });
    const key = objectKey(this.unitOfWork.organisationId, file.id);

    // The object is written before the record commits; if the record rolls back, nothing would point to it.
    this.unitOfWork.afterRollback(() => this.deleteOrphan(key, file.id));
    const ciphertext = await buffer(Readable.from([bytes]).pipe(cipher.encryptStream()));
    await this.storage.put(key, Readable.from([ciphertext]), ciphertext.length);

    return file.id;
  }

  /**
   * Stream-encrypt a readable file source in 64 KiB AES-256-GCM segments to a temp file and upload it to
   * storage without buffering the full file in RAM. Always cleans up its temp file on completion or error.
   * @param input filename, expected content type and readable plaintext stream
   * @param limits allowed content types and maximum plaintext bytes (defaults to 2 GiB)
   * @throws {BadRequestException} when the type or magic bytes do not match
   * @throws {PayloadTooLargeException} when the stream exceeds maxBytes
   */
  public async storeStream(
    input: StreamFileInput,
    limits: StoreStreamLimits = {},
  ): Promise<{ readonly id: string; readonly size: number }> {
    const { allow = FILE_CONTENT_TYPES, maxBytes = MAX_FULL_EXPORT_BYTES } = limits;
    const extension = extname(input.name).toLowerCase();

    if (!allow.includes(input.contentType) || !FILE_TYPES[input.contentType].extensions.includes(extension)) {
      input.stream.destroy();
      throw uploadRejected('file_type_not_allowed');
    }

    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
      input.stream.destroy();
      throw new Error('maxBytes must be a positive safe integer');
    }

    const cipher = await this.encryption.cipher();
    const encryptedTmpPath = join(tmpdir(), `campie-stream-enc-${randomUUID()}.bin`);
    let plaintextSize = 0;
    let headerPrefix = Buffer.alloc(0);
    let signatureChecked = false;

    const inspect = new Transform({
      transform(chunk: Buffer, _encoding, done: TransformCallback) {
        plaintextSize += chunk.length;

        if (!Number.isSafeInteger(plaintextSize) || plaintextSize > maxBytes) {
          done(uploadRejected('file_too_large'));

          return;
        }

        if (!signatureChecked) {
          headerPrefix = Buffer.concat([headerPrefix, chunk]);

          if (headerPrefix.length >= SIGNATURE_PREFIX_BYTES) {
            signatureChecked = true;

            if (!matchesSignature(input.contentType, headerPrefix)) {
              done(uploadRejected('file_type_not_allowed'));

              return;
            }
          }
        }

        done(null, chunk);
      },
      flush(done: TransformCallback) {
        if (!signatureChecked && (headerPrefix.length === 0 || !matchesSignature(input.contentType, headerPrefix))) {
          done(uploadRejected('file_type_not_allowed'));

          return;
        }

        done();
      },
    });

    try {
      await pipelineAsync(input.stream, inspect, cipher.encryptStream(), createWriteStream(encryptedTmpPath));

      const { size: ciphertextLength } = await stat(encryptedTmpPath);
      const file = await this.files.create({
        contentType: input.contentType,
        name: cipher.encrypt(input.name),
        size: plaintextSize,
      });
      const key = objectKey(this.unitOfWork.organisationId, file.id);

      this.unitOfWork.afterRollback(() => this.deleteOrphan(key, file.id));
      await this.storage.put(key, createReadStream(encryptedTmpPath), ciphertextLength);

      return { id: file.id, size: plaintextSize };
    } finally {
      await rm(encryptedTmpPath, { force: true });
    }
  }

  /**
   * Stream-encrypt a local file on disk in 64 KiB AES-256-GCM segments straight to storage without holding
   * a database transaction open or writing a second encrypted copy to disk. Only the tiny file-record insert
   * (and cleanup on upload failure) opens a short unit of work.
   * @param organisationId Organisation id
   * @param cipher preloaded Organisation cipher
   * @param input filename, expected content type and path to the local plaintext file
   * @param limits allowed content types and maximum plaintext bytes (defaults to 2 GiB)
   * @throws {BadRequestException} when the type or magic bytes do not match
   * @throws {PayloadTooLargeException} when the file exceeds maxBytes
   */
  public async storeFromFile(
    organisationId: string,
    cipher: OrganisationCipher,
    input: LocalFileInput,
    limits: StoreStreamLimits = {},
  ): Promise<{ readonly id: string; readonly size: number }> {
    const { allow = FILE_CONTENT_TYPES, maxBytes = MAX_FULL_EXPORT_BYTES } = limits;
    const extension = extname(input.name).toLowerCase();

    if (!allow.includes(input.contentType) || !FILE_TYPES[input.contentType].extensions.includes(extension)) {
      throw uploadRejected('file_type_not_allowed');
    }

    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
      throw new Error('maxBytes must be a positive safe integer');
    }

    const { size: plaintextSize } = await stat(input.path);

    if (!Number.isSafeInteger(plaintextSize) || plaintextSize > maxBytes) {
      throw uploadRejected('file_too_large');
    }

    const prefix = await readPrefix(input.path, SIGNATURE_PREFIX_BYTES);

    if (prefix.length === 0 || !matchesSignature(input.contentType, prefix)) {
      throw uploadRejected('file_type_not_allowed');
    }

    const ciphertextLength = encryptedStreamLength(plaintextSize);

    // Tiny UoW: only allocate the DB record, then release the connection before streaming up to 2 GiB to storage.
    const file = await this.unitOfWork.run(organisationId, () =>
      this.files.create({
        contentType: input.contentType,
        name: cipher.encrypt(input.name),
        size: plaintextSize,
      }),
    );
    const key = objectKey(organisationId, file.id);

    try {
      const encryptedStream = pipeline(createReadStream(input.path), cipher.encryptStream(), () => undefined);

      await this.storage.put(key, encryptedStream, ciphertextLength);
    } catch (error) {
      await this.cleanupFailedUpload(organisationId, key, file.id);
      throw error;
    }

    return { id: file.id, size: plaintextSize };
  }

  /**
   * Create a short-lived link that opens a file of the current Organisation without a session. Call it only
   * after checking the caller may see the file.
   * @param fileId the file's id
   * @param notAfter optional hard upper bound on the link's expiry (e.g. a short-lived PDF job's expiresAt)
   * @param lifetimeMs optional lifetime in milliseconds (defaults to 5 minutes)
   */
  public async link(fileId: string, notAfter?: Date, lifetimeMs = LINK_LIFETIME_MS): Promise<FileLink> {
    const file = await this.files.getByIdOrThrow(fileId);
    const defaultExpiresAt = new Date(this.clock.now().getTime() + lifetimeMs);
    const expiresAt =
      notAfter !== undefined && notAfter.getTime() < defaultExpiresAt.getTime() ? notAfter : defaultExpiresAt;

    const token = signDownloadToken(this.linkKey(), {
      organisationId: this.unitOfWork.organisationId,
      fileId: file.id,
      expiresAt,
    });

    return { url: `/api/downloads/${token}`, expiresAt: expiresAt.toISOString() };
  }

  /**
   * Create short-lived links to several files of the current Organisation at once, in one query. Call it
   * only after checking the caller may see the files.
   * @param fileIds the files' ids
   * @param lifetimeMs optional lifetime in milliseconds (defaults to 5 minutes)
   * @returns a link by file id; a file that does not exist has none
   */
  public async links(fileIds: readonly string[], lifetimeMs = LINK_LIFETIME_MS): Promise<Map<string, FileLink>> {
    const existing = await this.files.listByIds(fileIds);
    const expiresAt = new Date(this.clock.now().getTime() + lifetimeMs);

    return new Map(
      existing.map(({ id: fileId }) => {
        const token = signDownloadToken(this.linkKey(), {
          organisationId: this.unitOfWork.organisationId,
          fileId,
          expiresAt,
        });

        return [fileId, { url: `/api/downloads/${token}`, expiresAt: expiresAt.toISOString() }];
      }),
    );
  }

  /**
   * Read the names files were uploaded with, decrypted, in one query.
   * @param fileIds the files' ids
   * @returns a name by file id; a file that does not exist has none
   */
  public async names(fileIds: readonly string[]): Promise<Map<string, string>> {
    const existing = await this.files.listByIds(fileIds);

    if (existing.length === 0) {
      return new Map();
    }

    const cipher = await this.encryption.cipher();

    return new Map(existing.map((file) => [file.id, cipher.decrypt(file.name)]));
  }

  /**
   * Read metadata (decrypted upload name, content type, size) for several files in one query.
   * @param fileIds the files' ids
   * @returns metadata by file id; a file that does not exist has none
   */
  public async describe(
    fileIds: readonly string[],
  ): Promise<Map<string, { readonly name: string; readonly contentType: FileContentType; readonly size: number }>> {
    const existing = await this.files.listByIds(fileIds);

    if (existing.length === 0) {
      return new Map();
    }

    const cipher = await this.encryption.cipher();

    return new Map(
      existing.map((file) => [
        file.id,
        { name: cipher.decrypt(file.name), contentType: file.contentType, size: file.size },
      ]),
    );
  }

  /**
   * Open the file a download link grants, in its Organisation's unit of work.
   * @param token the token from the link
   * @throws {NotFoundException} when the token is not one this platform signed, or it expired
   */
  public async open(token: string): Promise<FileDownload> {
    const grant = readDownloadToken(this.linkKey(), token);

    if (grant === null || grant.expiresAt <= this.clock.now()) {
      throw new NotFoundException();
    }

    const { file, cipher } = await this.unitOfWork.run(grant.organisationId, async () => ({
      file: await this.files.getByIdOrThrow(grant.fileId),
      cipher: await this.encryption.cipher(),
    }));

    return {
      id: file.id,
      contentType: file.contentType,
      name: cipher.decrypt(file.name),
      size: file.size,
      content: await this.decrypted(grant.organisationId, file.id, cipher),
    };
  }

  /**
   * Open a file of the current Organisation as a decrypted stream. Call only after verifying the
   * caller may read the file in the current Organisation's unit of work.
   * @param fileId the file's id
   */
  public async openById(fileId: string): Promise<FileDownload> {
    const file = await this.files.getByIdOrThrow(fileId);
    const cipher = await this.encryption.cipher();

    return {
      id: file.id,
      contentType: file.contentType,
      name: cipher.decrypt(file.name),
      size: file.size,
      content: await this.decrypted(this.unitOfWork.organisationId, file.id, cipher),
    };
  }

  /**
   * Read a whole file of the current Organisation, decrypted, for the server's own use (a logo in a
   * generated document, an email's attachment). Call it only for files the reader may see.
   * @param fileId the file's id
   */
  public async read(fileId: string): Promise<{ name: string; contentType: FileContentType; bytes: Buffer }> {
    const file = await this.files.getByIdOrThrow(fileId);
    const cipher = await this.encryption.cipher();

    const content = await this.decrypted(this.unitOfWork.organisationId, file.id, cipher);

    return { name: cipher.decrypt(file.name), contentType: file.contentType, bytes: await buffer(content) };
  }

  /**
   * Copy a file of the current Organisation into a new encrypted file record and stored object, so removing
   * either copy later leaves the other intact.
   * @param fileId the source file's id
   */
  public async copy(fileId: string): Promise<string> {
    const { name, contentType, bytes } = await this.read(fileId);
    const cipher = await this.encryption.cipher();

    const duplicate = await this.files.create({
      contentType,
      name: cipher.encrypt(name),
      size: bytes.length,
    });
    const key = objectKey(this.unitOfWork.organisationId, duplicate.id);

    this.unitOfWork.afterRollback(() => this.deleteOrphan(key, duplicate.id));
    const ciphertext = await buffer(Readable.from([bytes]).pipe(cipher.encryptStream()));
    await this.storage.put(key, Readable.from([ciphertext]), ciphertext.length);

    return duplicate.id;
  }

  /**
   * Remove a file record of the current Organisation; its stored object follows once the removal commits.
   * @param fileId the file's id
   */
  public async remove(fileId: string): Promise<void> {
    await this.files.remove(fileId);

    this.jobs.enqueue(deleteStoredFileJob, { fileId });
  }

  /**
   * Stream a stored file's verified plaintext outside a unit of work using a previously loaded cipher.
   * Call only after verifying the caller may read the file in that Organisation.
   * @param organisationId the file's Organisation
   * @param fileId the file's id
   * @param cipher the Organisation's cipher
   */
  public openDecryptedStream(organisationId: string, fileId: string, cipher: OrganisationCipher): Promise<Readable> {
    return this.decrypted(organisationId, fileId, cipher);
  }

  /**
   * Check whether a stored object currently exists in storage for an Organisation's file.
   * @param organisationId the file's Organisation
   * @param fileId the file's id
   */
  public objectExists(organisationId: string, fileId: string): Promise<boolean> {
    return this.storage.exists(objectKey(organisationId, fileId));
  }

  /**
   * Stream a stored file's plaintext.
   * @param organisationId the file's Organisation
   * @param fileId the file's id
   * @param cipher the Organisation's cipher
   */
  private async decrypted(organisationId: string, fileId: string, cipher: OrganisationCipher): Promise<Readable> {
    const ciphertext = await this.storage.get(objectKey(organisationId, fileId));

    // The decrypting stream carries the errors of both, so the reader sees any failure.
    return pipeline(ciphertext, cipher.decryptStream(), () => undefined);
  }

  /**
   * Delete the stored object of a file whose record rolled back. Best effort: a failure is logged, so the
   * rollback's own error still reaches the caller.
   * @param key the object's key
   * @param fileId the rolled-back file's id, for the log
   */
  private async deleteOrphan(key: string, fileId: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (error) {
      this.logger.error(
        `Stored object of rolled-back file ${fileId} was not deleted: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Clean up both the DB record and any partial stored object after an out-of-transaction upload fails.
   * Best effort so the original upload error still reaches the caller.
   * @param organisationId Organisation id
   * @param key the object's key
   * @param fileId the created file's id
   */
  private async cleanupFailedUpload(organisationId: string, key: string, fileId: string): Promise<void> {
    try {
      await this.unitOfWork.run(organisationId, () => this.files.remove(fileId));
    } catch (error) {
      this.logger.error(
        `Failed to remove DB record of failed upload ${fileId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    await this.deleteOrphan(key, fileId);
  }

  /**
   * Derive the key that signs download links.
   */
  private linkKey() {
    return downloadLinkKey(this.keyProvider.masterKey());
  }
}

/**
 * Rewrite an image to be published without its metadata.
 * @param contentType the type its content was told to be
 * @param bytes the image
 * @returns null when it is no image, or not built like one
 */
function publishable(contentType: FileContentType, bytes: Buffer): Buffer | null {
  return isImage(contentType) ? withoutMetadata(contentType, bytes) : null;
}

/**
 * Tell whether a file's type is an image's.
 * @param contentType the type
 */
function isImage(contentType: FileContentType): contentType is ImageContentType {
  return contentType.startsWith('image/');
}

/**
 * Check whether the leading bytes match any known magic-byte signature for a file content type.
 * @param contentType expected content type
 * @param bytes leading bytes of the file
 */
function matchesSignature(contentType: FileContentType, bytes: Buffer): boolean {
  return FILE_TYPES[contentType].signatures.some((signature) =>
    signature.every(([offset, part]) => bytes.subarray(offset, offset + part.length).equals(part)),
  );
}

/**
 * Read up to maxBytes from the start of a file on disk to inspect its magic bytes.
 * @param filePath path to the file
 * @param maxBytes maximum leading bytes to read
 */
async function readPrefix(filePath: string, maxBytes: number): Promise<Buffer> {
  const handle = await openFile(filePath, 'r');

  try {
    const buf = Buffer.alloc(maxBytes);
    const { bytesRead } = await handle.read(buf, 0, maxBytes, 0);

    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * Tell an upload's type from its first bytes, and check that its name's extension agrees.
 * @param upload the file as uploaded
 * @returns null when the content is no allowed type or the name claims another
 */
function contentTypeOf({ name, bytes }: FileUpload): FileContentType | null {
  const extension = extname(name).toLowerCase();

  for (const contentType of FILE_CONTENT_TYPES) {
    if (FILE_TYPES[contentType].extensions.includes(extension) && matchesSignature(contentType, bytes)) {
      return contentType;
    }
  }

  return null;
}
