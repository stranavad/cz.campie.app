import { Readable } from 'node:stream';
import { ConflictException, Controller, Delete, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';

import { fileLinkSchema, ZIP_CONTENT_TYPE, type FileLink } from '@repo/schema/files';

import { createAdmin, createOrganisation, type RequestHeaders } from '../../testing/fixtures.ts';
import { withClient } from '../../testing/services/postgres.ts';
import { useTestApp } from '../../testing/test-app.ts';
import { Access } from '../access/access.decorator.ts';
import { Requires } from '../access/permission.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from './file-upload.ts';
import { FileService } from './file.service.ts';

// Stands in for the features that will upload, link and delete files, each after its own permission check.
@Access('admin')
@Requires('member')
@Controller('test-files')
class TestFilesController {
  constructor(private readonly files: FileService) {}

  @Post()
  @UseGuards(FileUploadGuard)
  public async upload(@UploadedFile() upload: FileUpload) {
    return { id: await this.files.store(upload) };
  }

  // A feature that stores a file and then fails, rolling its unit of work back.
  @Post('failing')
  @UseGuards(FileUploadGuard)
  public async uploadThenFail(@UploadedFile() upload: FileUpload) {
    await this.files.store(upload);

    throw new ConflictException();
  }

  @Post(':id/link')
  public link(@Param('id') id: string) {
    return this.files.link(id);
  }

  @Post(':id/copy')
  public async copy(@Param('id') id: string) {
    return { id: await this.files.copy(id) };
  }

  @Post(':id/copy-failing')
  public async copyThenFail(@Param('id') id: string) {
    await this.files.copy(id);

    throw new ConflictException();
  }

  @Delete(':id')
  @HttpCode(204)
  public remove(@Param('id') id: string) {
    return this.files.remove(id);
  }

  @Post('stream-zip')
  public async storeZipStream() {
    // Larger than 64 KiB so multiple AES-256-GCM segments are streamed.
    const zipBytes = Buffer.concat([
      Buffer.from('504b0304', 'hex'),
      Buffer.from('fake-secret-archive-marker'),
      Buffer.alloc(90 * 1024, 0x42),
    ]);

    return this.files.storeStream(
      {
        name: 'archiv.zip',
        contentType: ZIP_CONTENT_TYPE,
        stream: Readable.from([zipBytes.subarray(0, 20_000), zipBytes.subarray(20_000)]),
      },
      { allow: [ZIP_CONTENT_TYPE] },
    );
  }

  @Post('stream-zip-too-large')
  public async storeZipStreamTooLarge() {
    const zipBytes = Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(1024, 0x41)]);

    return this.files.storeStream(
      { name: 'velky.zip', contentType: ZIP_CONTENT_TYPE, stream: Readable.from([zipBytes]) },
      { allow: [ZIP_CONTENT_TYPE], maxBytes: 512 },
    );
  }
}

// Obviously fake documents: the smallest bytes each type is recognised by, plus a readable marker.
const PDF = Buffer.from('%PDF-1.7\n% fake health report of Testovací Dítě\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('fake scan')]);
const JPEG = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.from('fake photo')]);

describe('files', () => {
  const { app, http, files, database, clock, jobs, expectIsolated } = useTestApp({
    controllers: [TestFilesController],
  });

  let signedIn: Map<string, RequestHeaders>;

  beforeEach(() => {
    signedIn = new Map();
  });

  // The headers of an admin of the Organisation, signed in once per test.
  const asAdminOf = async (organisationId: string): Promise<RequestHeaders> => {
    const known = signedIn.get(organisationId);

    if (known !== undefined) {
      return known;
    }

    const headers = (await createAdmin(app(), { memberOf: [organisationId] })).headers(organisationId);
    signedIn.set(organisationId, headers);

    return headers;
  };

  const send = async (organisationId: string, bytes: Buffer, name: string) =>
    http()
      .post('/api/test-files')
      .set(await asAdminOf(organisationId))
      .attach('file', bytes, name);

  const upload = async (organisationId: string, bytes: Buffer, name: string): Promise<string> => {
    const response = await send(organisationId, bytes, name);
    expect(response.status).toBe(201);

    return (response.body as { id: string }).id;
  };

  const requestLink = async (organisationId: string, fileId: string): Promise<FileLink> => {
    const response = await http()
      .post(`/api/test-files/${fileId}/link`)
      .set(await asAdminOf(organisationId));
    expect(response.status).toBe(201);

    return fileLinkSchema.parse(response.body);
  };

  const countFileRecords = async () => {
    const { rows } = await withClient(database().ownerUrl, (client) =>
      client.query<{ count: number }>('SELECT count(*)::int AS count FROM files'),
    );

    return rows[0]?.count;
  };

  it('stores an upload only as ciphertext', async () => {
    const organisationId = await createOrganisation(app());

    const response = await send(organisationId, PDF, 'zprava.pdf');

    expect(response.status).toBe(201);
    const stored = [...files().objects.values()];
    expect(stored).toHaveLength(1);
    expect(stored[0]?.includes('Testovací Dítě')).toBe(false);
    expect(stored[0]?.includes('%PDF')).toBe(false);
  });

  it.each([
    ['text named as a PDF', Buffer.from('<script>alert(1)</script>'), 'zprava.pdf'],
    ['an empty file', Buffer.alloc(0), 'zprava.pdf'],
    ['a PDF named as something else', PDF, 'zprava.html'],
    ['a PNG named as a PDF', PNG, 'sken.pdf'],
  ])('rejects %s and stores nothing', async (_case, bytes, name) => {
    const organisationId = await createOrganisation(app());

    const response = await send(organisationId, bytes, name);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'file_type_not_allowed' });
    expect(files().objects.size).toBe(0);
    expect(await countFileRecords()).toBe(0);
  });

  it.each([
    [PDF, 'Zpráva lékaře.PDF'],
    [JPEG, 'foto.jpeg'],
    [JPEG, 'foto.JPG'],
    [PNG, 'sken.png'],
  ])('accepts a PDF, JPG or PNG whose name agrees with its content: %#', async (bytes, name) => {
    const organisationId = await createOrganisation(app());

    const response = await send(organisationId, bytes, name);

    expect(response.status).toBe(201);
  });

  it('rejects a file over 10 MB and stores nothing', async () => {
    const organisationId = await createOrganisation(app());
    const tooLarge = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024 + 1 - PDF.length)]);

    const response = await send(organisationId, tooLarge, 'zprava.pdf');

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ code: 'file_too_large' });
    expect(files().objects.size).toBe(0);
    expect(await countFileRecords()).toBe(0);
  });

  it('accepts a file of exactly 10 MB', async () => {
    const organisationId = await createOrganisation(app());
    const largest = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024 - PDF.length)]);

    const response = await send(organisationId, largest, 'zprava.pdf');

    expect(response.status).toBe(201);
  });

  it('rejects a request without a file', async () => {
    const organisationId = await createOrganisation(app());

    const response = await http()
      .post('/api/test-files')
      .set(await asAdminOf(organisationId))
      .field('label', 'zpráva');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'file_missing' });
  });

  it('opens a file inline through its link, with its type and name, and keeps it out of caches', async () => {
    const organisationId = await createOrganisation(app());
    const fileId = await upload(organisationId, PDF, 'Zpráva lékaře.pdf');

    const link = await requestLink(organisationId, fileId);
    const download = await http().get(link.url).buffer(true);

    expect(download.status).toBe(200);
    expect(download.body).toEqual(PDF);
    expect(download.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-length': String(PDF.length),
      'content-disposition': `inline; filename="Zprava lekare.pdf"; filename*=UTF-8''Zpr%C3%A1va%20l%C3%A9ka%C5%99e.pdf`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
  });

  it('serves an image with its own type', async () => {
    const organisationId = await createOrganisation(app());
    const fileId = await upload(organisationId, PNG, 'sken.png');

    const download = await http()
      .get((await requestLink(organisationId, fileId)).url)
      .buffer(true);

    expect(download.headers['content-type']).toBe('image/png');
    expect(download.body).toEqual(PNG);
  });

  it('aborts the download of a file whose ciphertext was altered instead of ending it as complete', async () => {
    const organisationId = await createOrganisation(app());
    // Past the first 64 KiB segment, so verified bytes are already on their way when the last one fails.
    const fileId = await upload(organisationId, Buffer.concat([PDF, Buffer.alloc(100 * 1024)]), 'zprava.pdf');
    for (const ciphertext of files().objects.values()) {
      ciphertext.writeUInt8(ciphertext.readUInt8(ciphertext.length - 1) ^ 1, ciphertext.length - 1);
    }

    await expect(
      http()
        .get((await requestLink(organisationId, fileId)).url)
        .buffer(true),
    ).rejects.toThrow('aborted');
  });

  it('opens a link until its five minutes are up, and not after', async () => {
    const organisationId = await createOrganisation(app());
    const fileId = await upload(organisationId, PDF, 'zprava.pdf');
    const link = await requestLink(organisationId, fileId);

    expect(link.expiresAt).toBe(new Date(clock().now().getTime() + 5 * 60 * 1000).toISOString());
    clock().advance(5 * 60 * 1000 - 1000);
    expect((await http().get(link.url)).status).toBe(200);
    clock().advance(1000);
    expect((await http().get(link.url)).status).toBe(404);
  });

  it('refuses a link whose token was altered', async () => {
    const organisationId = await createOrganisation(app());
    const fileId = await upload(organisationId, PDF, 'zprava.pdf');
    const { url } = await requestLink(organisationId, fileId);
    const later = String(Math.floor(clock().now().getTime() / 1000) + 3600);
    const parts = url.split('.');

    const extended = [...parts.slice(0, 2), later, parts[3]].join('.');

    expect((await http().get(extended)).status).toBe(404);
    const flipped = url.endsWith('A') ? 'B' : 'A';
    expect((await http().get(`${url.slice(0, -1)}${flipped}`)).status).toBe(404);
    expect((await http().get('/api/downloads/not-a-token')).status).toBe(404);
  });

  it("never links or opens another Organisation's file", async () => {
    const organisationA = await createOrganisation(app());
    const organisationB = await createOrganisation(app());
    const fileOfA = await upload(organisationA, PDF, 'zprava.pdf');
    const fileOfB = await upload(organisationB, PDF, 'zprava.pdf');
    const linkOfB = await requestLink(organisationB, fileOfB);
    const asB = await asAdminOf(organisationB);

    await expectIsolated(() => http().post(`/api/test-files/${fileOfA}/link`).set(asB));
    // B's valid link with A's file id swapped in.
    await expectIsolated(() => http().get(linkOfB.url.replace(fileOfB, fileOfA)));
    await expectIsolated(() => http().get(linkOfB.url.replace(fileOfB, fileOfA).replace(organisationB, organisationA)));
    expect((await http().get(linkOfB.url)).status).toBe(200);
  });

  it('removes the stored object once the deletion of its record commits', async () => {
    const organisationId = await createOrganisation(app());
    const fileId = await upload(organisationId, PDF, 'zprava.pdf');
    const link = await requestLink(organisationId, fileId);

    const response = await http()
      .delete(`/api/test-files/${fileId}`)
      .set(await asAdminOf(organisationId));

    expect(response.status).toBe(204);
    expect(await countFileRecords()).toBe(0);
    expect((await http().get(link.url)).status).toBe(404);
    expect(await jobs().drain()).toEqual([{ job: 'files.delete-stored', outcome: 'completed' }]);
    expect(files().objects.size).toBe(0);
  });

  it("never deletes another Organisation's file", async () => {
    const organisationA = await createOrganisation(app());
    const organisationB = await createOrganisation(app());
    const fileOfA = await upload(organisationA, PDF, 'zprava.pdf');
    const asB = await asAdminOf(organisationB);

    await expectIsolated(() => http().delete(`/api/test-files/${fileOfA}`).set(asB));
    expect(await jobs().drain()).toEqual([]);
    expect(files().objects.size).toBe(1);
  });

  it('removes the stored object of an upload whose unit of work rolls back', async () => {
    const organisationId = await createOrganisation(app());

    const response = await http()
      .post('/api/test-files/failing')
      .set(await asAdminOf(organisationId))
      .attach('file', PDF, 'zprava.pdf');

    expect(response.status).toBe(409);
    expect(await countFileRecords()).toBe(0);
    expect(files().objects.size).toBe(0);
  });

  it('copies a file into an independent encrypted object, cleans up on rollback, and isolates across Organisations', async () => {
    const organisationA = await createOrganisation(app());
    const organisationB = await createOrganisation(app());
    const sourceId = await upload(organisationA, PDF, 'vypis.pdf');

    const copyResponse = await http()
      .post(`/api/test-files/${sourceId}/copy`)
      .set(await asAdminOf(organisationA));
    expect(copyResponse.status).toBe(201);
    const copyId = (copyResponse.body as { id: string }).id;
    expect(copyId).not.toBe(sourceId);
    expect(files().objects.size).toBe(2);

    // Deleting the source leaves the copied object intact and downloadable.
    await http()
      .delete(`/api/test-files/${sourceId}`)
      .set(await asAdminOf(organisationA))
      .expect(204);
    expect(await jobs().drain()).toEqual([{ job: 'files.delete-stored', outcome: 'completed' }]);
    expect(files().objects.size).toBe(1);

    const download = await http()
      .get((await requestLink(organisationA, copyId)).url)
      .buffer(true);
    expect(download.status).toBe(200);
    expect(download.body).toEqual(PDF);

    // Rolled-back copy leaves no orphan object behind.
    const failedCopy = await http()
      .post(`/api/test-files/${copyId}/copy-failing`)
      .set(await asAdminOf(organisationA));
    expect(failedCopy.status).toBe(409);
    expect(files().objects.size).toBe(1);

    // Another Organisation cannot copy Organisation A's file.
    const asB = await asAdminOf(organisationB);
    await expectIsolated(() => http().post(`/api/test-files/${copyId}/copy`).set(asB));
  });

  it('stream-encrypts a multi-segment ZIP archive via storeStream, rejects ZIP on standard uploads, and enforces maxBytes', async () => {
    const organisationId = await createOrganisation(app());
    const headers = await asAdminOf(organisationId);

    // Standard Guardian/admin uploads never allow application/zip.
    const zipUpload = await send(
      organisationId,
      Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.from('zip')]),
      'archiv.zip',
    );
    expect(zipUpload.status).toBe(400);
    expect(zipUpload.body).toMatchObject({ code: 'file_type_not_allowed' });

    // Internal storeStream encrypts multi-segment ZIP ciphertext and serves exact plaintext via download link.
    const stored = await http().post('/api/test-files/stream-zip').set(headers);
    expect(stored.status).toBe(201);
    const { id, size } = stored.body as { id: string; size: number };
    expect(size).toBe(4 + 'fake-secret-archive-marker'.length + 90 * 1024);

    const storedCiphertext = [...files().objects.values()][0];
    expect(storedCiphertext).toBeDefined();
    expect(storedCiphertext?.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'))).toBe(false);
    expect(storedCiphertext?.includes('fake-secret-archive-marker')).toBe(false);

    const link = await requestLink(organisationId, id);
    const download = await http()
      .get(link.url)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toBe(ZIP_CONTENT_TYPE);
    expect(download.headers['content-length']).toBe(String(size));
    expect((download.body as Buffer).subarray(0, 4)).toEqual(Buffer.from('504b0304', 'hex'));
    expect((download.body as Buffer).includes('fake-secret-archive-marker')).toBe(true);

    // Exceeding maxBytes rejects with 413 and leaves no extra stored object or DB row.
    const tooLarge = await http().post('/api/test-files/stream-zip-too-large').set(headers);
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body).toMatchObject({ code: 'file_too_large' });
    expect(files().objects.size).toBe(1);
    expect(await countFileRecords()).toBe(1);
  });
});
