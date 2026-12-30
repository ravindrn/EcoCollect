// Run after npm run build. Mocked Prisma; no database connection or writes.
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

const area = 'ca6d845c-4ae5-4cc1-a948-097d930d6733';
const otherArea = '3e537b68-0ad5-4b0e-b803-e75d8ddb229e';
const place = '7bdf5ac2-46dd-4b3a-8f91-7d20420fafd3';
const second = '0551b208-fb97-473c-90a3-42baf740438c';
const uid = 'cbe72d38-258a-4125-b85f-38e1f7209189';
const counts = { wasteBins: 1, routeStops: 2, citizenProfiles: 3 };
let rows, active, adminRole, seen, writes, writeFailure, txOptions;
const db = {
  user: { findUnique: async () => ({ role: adminRole, isActive: active }) },
  area: { findFirst: async ({ where }) => where.id === area && where.isActive ? { id: area } : null },
  place: {
    findMany: async ({ where, skip, take, select }) => { seen = { where, skip, take, select }; return rows.filter(r => r.areaId === where.areaId).slice(skip, skip + take); },
    count: async ({ where }) => rows.filter(r => r.areaId === where.areaId).length,
    findFirst: async ({ where }) => rows.find(r => r.id !== where.id?.not && r.name.toLowerCase() === where.name.equals.toLowerCase()) ?? null,
    findUnique: async ({ where }) => rows.find(r => r.id === where.id) ?? null,
    create: async ({ data }) => { if (writeFailure) throw writeFailure; writes++; const row = { ...data, id: second, _count: counts }; rows.push(row); return row; },
    update: async ({ where, data }) => { if (writeFailure) throw writeFailure; writes++; const row = rows.find(r => r.id === where.id); Object.assign(row, data); return row; },
  },
  $transaction: async (fn, options) => { txOptions = options; return fn(db); },
};
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://unused:unused@localhost:1/unused';
process.env.JWT_SECRET = 'synthetic-test-key-only-32-characters-long';
mock.module('../dist/lib/prisma.js', { namedExports: { prisma: db } });
const { placesAdminRouter } = await import('../dist/routes/placesAdmin.js');
const { errorHandler, notFoundHandler } = await import('../dist/middleware/error.js');
const { signAccessToken } = await import('../dist/lib/jwt.js');
const admin = 'Bearer ' + signAccessToken({ sub: uid, role: 'ADMIN' });
const citizen = 'Bearer ' + signAccessToken({ sub: uid, role: 'CITIZEN' });
const app = express();
app.use(express.json());
app.use('/admin/places', placesAdminRouter);
app.use(notFoundHandler);
app.use(errorHandler);
beforeEach(() => {
  rows = [{ id: place, name: 'Sample Road', areaId: area, _count: counts }];
  active = true; adminRole = 'ADMIN'; writes = 0; seen = undefined; txOptions = undefined; writeFailure = undefined;
});
test('list and write routes require an admin token', async () => {
  assert.equal((await request(app).get('/admin/places').query({ areaId: area })).status, 401);
  assert.equal((await request(app).post('/admin/places').set('Authorization', citizen).send({ areaId: area, name: 'New Road' })).status, 403);
  assert.equal(writes, 0);
});
test('inactive or demoted admin cannot use location management', async () => {
  active = false;
  assert.equal((await request(app).get('/admin/places').set('Authorization', admin).query({ areaId: area })).status, 403);
  active = true; adminRole = 'CITIZEN';
  assert.equal((await request(app).patch('/admin/places/' + place).set('Authorization', admin).send({ name: 'New Road' })).status, 403);
  assert.equal(writes, 0);
});
test('list is area-scoped, paginated and includes only linked record counts', async () => {
  const res = await request(app).get('/admin/places').set('Authorization', admin).query({ areaId: area, page: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.total, 1);
  assert.equal(res.body.data.pageSize, 25);
  assert.deepEqual(seen.where, { areaId: area });
  assert.deepEqual(seen.select._count.select, { wasteBins: true, routeStops: true, citizenProfiles: true });
  assert.deepEqual(res.body.data.items[0]._count, counts);
});
test('list rejects invalid area and page', async () => {
  for (const query of [{ areaId: 'bad' }, { areaId: area, page: 0 }]) {
    assert.equal((await request(app).get('/admin/places').set('Authorization', admin).query(query)).status, 400);
  }
});
test('create trims names and uses a serializable transaction', async () => {
  const res = await request(app).post('/admin/places').set('Authorization', admin).send({ areaId: area, name: '  New Road  ' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.name, 'New Road');
  assert.equal(res.body.data.areaId, area);
  assert.equal(writes, 1);
  assert.equal(txOptions.isolationLevel, 'Serializable');
});
test('rejects missing/inactive area, whitespace, long and extra fields', async () => {
  for (const body of [{ areaId: otherArea, name: 'Road' }, { areaId: area, name: '   ' }, { areaId: area, name: 'x'.repeat(121) }, { areaId: area, name: 'Road', id: second }]) {
    assert.equal((await request(app).post('/admin/places').set('Authorization', admin).send(body)).status, 400);
  }
  assert.equal(writes, 0);
});
test('rejects duplicate names including case and surrounding spaces', async () => {
  const res = await request(app).post('/admin/places').set('Authorization', admin).send({ areaId: area, name: ' SAMPLE road ' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'PLACE_NAME_TAKEN');
  assert.equal(writes, 0);
});
test('rename preserves ID, area and related record counts', async () => {
  const res = await request(app).patch('/admin/places/' + place).set('Authorization', admin).send({ name: 'Renamed Road' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.name, 'Renamed Road');
  assert.equal(res.body.data.id, place);
  assert.equal(res.body.data.areaId, area);
  assert.deepEqual(res.body.data._count, counts);
});
test('rename rejects duplicate names, unknown IDs, and attempts to change ward', async () => {
  rows.push({ id: second, areaId: otherArea, name: 'Other Road', _count: counts });
  assert.equal((await request(app).patch('/admin/places/' + place).set('Authorization', admin).send({ name: 'other road' })).status, 409);
  assert.equal((await request(app).patch('/admin/places/' + uid).set('Authorization', admin).send({ name: 'New' })).status, 404);
  assert.equal((await request(app).patch('/admin/places/' + place).set('Authorization', admin).send({ name: 'New', areaId: otherArea })).status, 400);
  assert.equal(writes, 0);
});
test('unique constraint and concurrent write conflicts return 409', async () => {
  for (const code of ['P2002', 'P2034']) {
    writeFailure = { code };
    const res = await request(app).post('/admin/places').set('Authorization', admin).send({ areaId: area, name: 'New Road' });
    assert.equal(res.status, 409);
  }
});
test('no location deletion endpoint is exposed', async () => {
  assert.equal((await request(app).delete('/admin/places/' + place).set('Authorization', admin)).status, 404);
  assert.equal(rows.length, 1);
});
