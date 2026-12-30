// Run after npm run build: node --experimental-test-module-mocks --test tests/binReporting.node.test.mjs
// Mocked Prisma integration: never connects to a database.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createRequire } from 'node:module';
import { crc32 } from 'node:zlib';
const { PNG } = createRequire(import.meta.url)('pngjs');
import {
  areaCodePrefix, nextBinCode, canTransition, reportUrl, createReportLimiter,
  createBinSchema, submitReportSchema, updateStatusSchema,
} from '../dist/services/binReporting.js';

const binId = 'ca6d845c-4ae5-4cc1-a948-097d930d6733';
const publicId = '3e537b68-0ad5-4b0e-b803-e75d8ddb229e';
const areaId = 'cbe72d38-258a-4125-b85f-38e1f7209189';
const userId = '7bdf5ac2-46dd-4b3a-8f91-7d20420fafd3';
const reportId = '0551b208-fb97-473c-90a3-42baf740438c';
const placeId = 'fac44a34-cd41-4d5d-82c5-7da8c40cf1db';
const fakeBin = { id: binId, publicId, code: 'BOP-001', landmark: 'Near bus stop',
  wasteType: 'GENERAL', area: { id: areaId, name: 'Bope', isActive: true },
  place: null, isActive: true, latitude: null, longitude: null };
let active = true;
let adminActive = true;
let currentStatus = 'PENDING';
let reportData;
let historyData;
let createdBinData;
let seenBinList;
let placeValid = true;
const photoId = 'a71b5ab9-6d0e-4a1c-83ce-19eb1065772e';
let seenDetailQuery;
let seenListQuery;
let storedPhoto;
const photoInfo = { id: photoId, position: 0, width: 2, height: 2, byteSize: 100, createdAt: new Date() };
function samplePng(width = 2, height = 2) {
  return PNG.sync.write({ width, height, data: Buffer.alloc(width * height * 4, 255) });
}
function pngChunk(type, data) {
  const bytes = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(bytes));
  return Buffer.concat([length, bytes, crc]);
}

const db = {
  user: { findUnique: async () => ({ role: 'ADMIN', isActive: adminActive }) },
  area: { findFirst: async ({ where }) => where.id === areaId ? { name: 'Bope' } : null },
  place: { findFirst: async ({ where }) => placeValid && where.areaId === areaId ? { id: placeId } : null },
  wasteBin: {
    findFirst: async ({ where, select }) => active && where.publicId === publicId
      ? Object.fromEntries(Object.keys(select).map(k => [k, k === 'area' ? { name: 'Bope' } : fakeBin[k]]))
      : null,
    findUnique: async ({ where }) => where.id === binId ? fakeBin : null,
    findMany: async ({ where, select }) => {
      if (where.code) return [{ code: 'BOP-001' }];
      seenBinList = where; return [{ ...fakeBin, _count: { reports: 1 } }];
    },
    count: async () => 1,
    create: async ({ data }) => { createdBinData = data; return { ...fakeBin, ...data }; },
    update: async ({ data }) => ({ ...fakeBin, ...data }),
  },
  binReport: {
    create: async ({ data }) => { reportData = data; return { id: reportId, status: 'PENDING', createdAt: new Date() }; },
    findUnique: async ({ where, include }) => {
      if (where.id !== reportId) return null;
      if (include) { seenDetailQuery = include; return { id: reportId, status: currentStatus, photos: [photoInfo], bin: fakeBin, history: [] }; }
      return { status: currentStatus };
    },
    updateMany: async ({ where, data }) => {
      if (where.status !== currentStatus) return { count: 0 };
      currentStatus = data.status; return { count: 1 };
    },
    findUniqueOrThrow: async () => ({ id: reportId, status: currentStatus, bin: fakeBin, history: [historyData] }),
    findMany: async ({ include }) => { seenListQuery = include; return []; },
    count: async () => 1,
    groupBy: async () => [{ status: 'PENDING', _count: { _all: 1 } }],
  },
  binReportHistory: { create: async ({ data }) => { historyData = data; } },
  binReportPhoto: { findFirst: async ({ where }) => where.reportId === reportId && where.id === photoId ? { content: storedPhoto ?? samplePng() } : null },
  $transaction: async fn => fn(db),
};
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://unused:unused@localhost:1/unused';
process.env.JWT_SECRET = 'synthetic-test-key-only-32-characters-long';
process.env.PUBLIC_REPORT_BASE_URL = 'http://localhost:5174';
mock.module('../dist/lib/prisma.js', { namedExports: { prisma: db } });
const { binPublicRouter, binAdminRouter } = await import('../dist/routes/bins.js');
const { errorHandler } = await import('../dist/middleware/error.js');
const { signAccessToken } = await import('../dist/lib/jwt.js');
const { normalizeBinPhoto } = await import('../dist/services/binPhotoEvidence.js');
const app = express();
app.use(express.json());
app.use('/public/bins', binPublicRouter);
app.use('/admin/bins', binAdminRouter);
app.use(errorHandler);
const adminToken = 'Bearer ' + signAccessToken({ sub: userId, role: 'ADMIN' });
const citizenToken = 'Bearer ' + signAccessToken({ sub: userId, role: 'CITIZEN' });

test('area prefix and sequence are readable, monotonic, and handle same prefix', () => {
  assert.equal(areaCodePrefix('Bope'), 'BOP');
  assert.equal(areaCodePrefix('පෝද්දල'), 'BIN');
  assert.equal(nextBinCode('BOP', ['BOP-001', 'BOP-009', 'POD-800']), 'BOP-010');
  assert.equal(nextBinCode('POD', []), 'POD-001');
});
test('registration requires both GPS coordinates and validates range', () => {
  const base = { areaId, landmark: 'Bus stop', wasteType: 'GENERAL' };
  assert.ok(createBinSchema.safeParse(base).success);
  assert.ok(!createBinSchema.safeParse({ ...base, latitude: 6 }).success);
  assert.ok(!createBinSchema.safeParse({ ...base, latitude: 100, longitude: 80 }).success);
  assert.ok(createBinSchema.safeParse({ ...base, latitude: 6, longitude: 80 }).success);
});
test('anonymous report rejects unknown fields, bad issue, excessive length and OTHER without details', () => {
  assert.ok(submitReportSchema.safeParse({ issueType: 'DAMAGED' }).success);
  assert.ok(!submitReportSchema.safeParse({ issueType: 'OTHER', description: ' ' }).success);
  assert.ok(!submitReportSchema.safeParse({ issueType: 'FAKE' }).success);
  assert.ok(!submitReportSchema.safeParse({ issueType: 'DAMAGED', userId }).success);
  assert.ok(!submitReportSchema.safeParse({ issueType: 'DAMAGED', description: 'x'.repeat(1001) }).success);
});
test('status transitions and reject/reopen reasons are checked', () => {
  assert.ok(canTransition('PENDING', 'RESOLVED'));
  assert.ok(canTransition('RESOLVED', 'PENDING'));
  assert.ok(!canTransition('RESOLVED', 'IN_PROGRESS'));
  assert.ok(!canTransition('PENDING', 'PENDING'));
  assert.ok(!updateStatusSchema.safeParse({ expectedStatus: 'PENDING', status: 'REJECTED' }).success);
});
test('rate limit allows quota, blocks extra, resets after expiry and bounds storage', () => {
  const limiter = createReportLimiter(1000, 2, 2);
  assert.equal(limiter('a', 0), 0);
  assert.equal(limiter('a', 1), 0);
  assert.ok(limiter('a', 2) > 0);
  assert.equal(limiter('b', 3), 0);
  assert.ok(limiter('c', 4) > 0);
  assert.equal(limiter('a', 1000), 0);
});
test('QR URL uses configured origin and opaque public ID', () => {
  assert.equal(reportUrl('https://ecocollect.example', publicId), 'https://ecocollect.example/report/bin/' + publicId);
});
test('public bin lookup does not require login or expose internal IDs', async () => {
  const res = await request(app).get('/public/bins/' + publicId);
  assert.equal(res.status, 200); assert.equal(res.body.data.code, 'BOP-001');
  assert.equal(res.body.data.area.name, 'Bope');
  assert.ok(!('id' in res.body.data)); assert.ok(!('publicId' in res.body.data));
});
test('public submission records pending report and initial audit history', async () => {
  const res = await request(app).post('/public/bins/' + publicId + '/reports').send({ issueType: 'OVERFLOWING', description: 'Needs collection' });
  assert.equal(res.status, 201); assert.equal(res.body.data.id, reportId);
  assert.equal(reportData.binId, binId); assert.equal(reportData.history.create.newStatus, 'PENDING');
});
test('inactive bin cannot be read or reported', async () => {
  active = false;
  try {
    assert.equal((await request(app).get('/public/bins/' + publicId)).status, 404);
    assert.equal((await request(app).post('/public/bins/' + publicId + '/reports').send({ issueType: 'DAMAGED' })).status, 404);
  } finally { active = true; }
});
test('public invalid request is rejected before database write', async () => {
  const res = await request(app).post('/public/bins/' + publicId + '/reports').send({ issueType: 'DAMAGE' });
  assert.equal(res.status, 400);
});
test('admin endpoints deny no token and citizen token', async () => {
  assert.equal((await request(app).get('/admin/bins')).status, 401);
  assert.equal((await request(app).get('/admin/bins').set('Authorization', citizenToken)).status, 403);
});
test('deactivated admin token is refused', async () => {
  adminActive = false;
  try { assert.equal((await request(app).get('/admin/bins').set('Authorization', adminToken)).status, 403); }
  finally { adminActive = true; }
});
test('admin registration generates an area code and validates matching place', async () => {
  const body = { areaId, placeId, landmark: 'Bus stop', wasteType: 'GENERAL' };
  const res = await request(app).post('/admin/bins').set('Authorization', adminToken).send(body);
  assert.equal(res.status, 201); assert.equal(createdBinData.code, 'BOP-002');
  placeValid = false;
  try { assert.equal((await request(app).post('/admin/bins').set('Authorization', adminToken).send(body)).status, 400); }
  finally { placeValid = true; }
});
test('admin bin list applies area filter and QR produces a real PNG', async () => {
  const list = await request(app).get('/admin/bins?areaId=' + areaId).set('Authorization', adminToken);
  assert.equal(list.status, 200); assert.equal(seenBinList.areaId, areaId);
  const qr = await request(app).get('/admin/bins/' + binId + '/qr').set('Authorization', adminToken);
  assert.equal(qr.status, 200); assert.equal(qr.body.data.url, 'http://localhost:5174/report/bin/' + publicId);
  const png = Buffer.from(qr.body.data.qrImage.split(',')[1], 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});
test('status update records actor and history, stale update rejected', async () => {
  const change = { expectedStatus: 'PENDING', status: 'RESOLVED', remarks: 'Collected' };
  const res = await request(app).patch('/admin/bins/reports/' + reportId + '/status').set('Authorization', adminToken).send(change);
  assert.equal(res.status, 200); assert.equal(res.body.data.status, 'RESOLVED');
  assert.equal(historyData.changedBy, userId); assert.equal(historyData.previousStatus, 'PENDING');
  const stale = await request(app).patch('/admin/bins/reports/' + reportId + '/status').set('Authorization', adminToken).send(change);
  assert.equal(stale.status, 409);
});


test('photo normalization re-encodes pixels and drops original metadata', () => {
  const png = samplePng();
  const hidden = Buffer.from('Comment\0private GPS metadata');
  const withMetadata = Buffer.concat([png.subarray(0, 33), pngChunk('tEXt', hidden), png.subarray(33)]);
  const result = normalizeBinPhoto(withMetadata);
  assert.equal(result.width, 2); assert.equal(result.height, 2);
  const bytes = Buffer.from(result.content);
  assert.equal(bytes.includes(hidden), false);
  assert.equal(bytes.length, result.byteSize);
  assert.equal(PNG.sync.read(bytes).data.length, 16);
});
test('photo normalization rejects wrong format, trailing data, oversized dimensions and corrupt bytes', () => {
  assert.throws(() => normalizeBinPhoto(Buffer.from('not an image')));
  assert.throws(() => normalizeBinPhoto(Buffer.concat([samplePng(), Buffer.from('hidden payload')])));
  assert.throws(() => normalizeBinPhoto(samplePng(1025, 1)));
  const broken = samplePng(); broken[broken.length - 1] ^= 0xff;
  assert.throws(() => normalizeBinPhoto(broken));
});
test('photo normalization rejects an image that inflates beyond declared dimensions', () => {
  const big = samplePng(32, 32);
  const header = Buffer.from(big.subarray(16, 29)); header.writeUInt32BE(1, 0); header.writeUInt32BE(1, 4);
  const falseHeader = Buffer.concat([big.subarray(0, 8), pngChunk('IHDR', header), big.subarray(33)]);
  assert.throws(() => normalizeBinPhoto(falseHeader));
});
test('anonymous multipart report stores 3 photos atomically with report', async () => {
  const png = samplePng();
  const res = await request(app).post('/public/bins/' + publicId + '/reports')
    .field('issueType', 'DAMAGED').field('description', 'Photo example')
    .attach('photos', png, { filename: '1.png', contentType: 'image/png' })
    .attach('photos', png, { filename: '2.png', contentType: 'image/png' })
    .attach('photos', png, { filename: '3.png', contentType: 'image/png' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(reportData.photos.create.length, 3);
  assert.deepEqual(reportData.photos.create.map(p => p.position), [0, 1, 2]);
  assert.equal(reportData.photos.create[0].width, 2);
  assert.equal(reportData.history.create.newStatus, 'PENDING');
  storedPhoto = reportData.photos.create[0].content;
  assert.ok(!('photos' in res.body.data));
});
test('invalid photo cannot create a report', async () => {
  const before = reportData;
  const res = await request(app).post('/public/bins/' + publicId + '/reports')
    .field('issueType', 'DAMAGED').attach('photos', Buffer.from('not a PNG'), { filename: 'fake.png', contentType: 'image/png' });
  assert.equal(res.status, 400);
  assert.equal(reportData, before);
});
test('more than 3 photos is refused', async () => {
  const before = reportData;
  let req = request(app).post('/public/bins/' + publicId + '/reports').field('issueType', 'DAMAGED');
  for (let i = 0; i < 4; i++) req = req.attach('photos', samplePng(), { filename: 'photo.png', contentType: 'image/png' });
  assert.equal((await req).status, 400);
  assert.equal(reportData, before);
});
test('multipart file size limit is enforced', async () => {
  const res = await request(app).post('/public/bins/' + publicId + '/reports')
    .field('issueType', 'DAMAGED').attach('photos', Buffer.alloc(4 * 1024 * 1024 + 1), { filename: 'huge.png', contentType: 'image/png' });
  assert.equal(res.status, 413);
});
test('photo endpoint requires a current authorized admin and matching report', async () => {
  const path = '/admin/bins/reports/' + reportId + '/photos/' + photoId;
  assert.equal((await request(app).get(path)).status, 401);
  assert.equal((await request(app).get(path).set('Authorization', citizenToken)).status, 403);
  adminActive = false;
  try { assert.equal((await request(app).get(path).set('Authorization', adminToken)).status, 403); }
  finally { adminActive = true; }
  const photo = await request(app).get(path).set('Authorization', adminToken);
  assert.equal(photo.status, 200); assert.equal(photo.headers['content-type'], 'image/png');
  assert.match(photo.headers['cache-control'], /no-store/);
  assert.ok(Buffer.isBuffer(photo.body));
  const wrongReport = '/admin/bins/reports/' + binId + '/photos/' + photoId;
  assert.equal((await request(app).get(wrongReport).set('Authorization', adminToken)).status, 404);
  assert.equal((await request(app).get('/public/bins/' + publicId + '/photos/' + photoId)).status, 404);
});
test('report list and detail only select evidence count and metadata, never binary bytes', async () => {
  const list = await request(app).get('/admin/bins/reports').set('Authorization', adminToken);
  assert.equal(list.status, 200);
  assert.equal(seenListQuery._count.select.photos, true);
  assert.ok(!('photos' in seenListQuery));
  const detail = await request(app).get('/admin/bins/reports/' + reportId).set('Authorization', adminToken);
  assert.equal(detail.status, 200); assert.equal(detail.body.data.photos.length, 1);
  assert.ok(!('content' in seenDetailQuery.photos.select));
  assert.ok(!('content' in detail.body.data.photos[0]));
});
