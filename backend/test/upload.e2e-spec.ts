import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { getUploadDir } from '../src/upload/image-upload.options';

const PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

describe('Uploads (e2e)', () => {
  let app: INestApplication<App>;
  const uploadDir = resolve(getUploadDir());
  const sampleFilename = 'sample-public.png';

  beforeAll(async () => {
    mkdirSync(uploadDir, { recursive: true });
    writeFileSync(resolve(uploadDir, sampleFilename), PNG_BUFFER);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    rmSync(uploadDir, { recursive: true, force: true });
    await app.close();
  });

  it('serves an existing image file publicly with the right content type', async () => {
    const res = await request(app.getHttpServer())
      .get(`/upload/${sampleFilename}`)
      .expect(200);

    expect(res.headers['content-type']).toBe('image/png');
  });

  it('blocks directory listing (GET /upload)', async () => {
    await request(app.getHttpServer()).get('/upload').expect(404);
  });

  it('blocks path traversal, non-image extensions, and missing files', async () => {
    await request(app.getHttpServer())
      .get('/upload/..%2Fpackage.json')
      .expect(404);
    await request(app.getHttpServer())
      .get('/upload/..%2F..%2F.env')
      .expect(404);
    await request(app.getHttpServer())
      .get('/upload/not-an-image.txt')
      .expect(404);
    await request(app.getHttpServer())
      .get('/upload/missing.png')
      .expect(404);
  });
});
