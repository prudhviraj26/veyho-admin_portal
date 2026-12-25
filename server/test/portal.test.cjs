// Run after building the admin API and frontend. All connections use loopback.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http');
const { randomUUID, generateKeyPairSync } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const bcrypt = require('bcrypt');
const root = path.resolve(__dirname, '..');
const campus = path.resolve(root, '../../veyho-school_web_app');
function dependency(name) {
  try {
    return require(name);
  } catch (e) {
    const store = path.join(campus, 'node_modules/.pnpm');
    const pkg = fs.readdirSync(store).find((v) => v.startsWith(name.replace('/', '+') + '@'));
    if (!pkg) throw e;
    return require(path.join(store, pkg, 'node_modules', name));
  }
}
const { PGlite } = dependency('@electric-sql/pglite');
const { PGLiteSocketServer } = dependency('@electric-sql/pglite-socket');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}
async function port() {
  const s = http.createServer();
  const n = await listen(s);
  s.close();
  return n;
}
test('Isolated admin portal', { timeout: 90000 }, async (t) => {
  const db = await PGlite.create();
  const school = randomUUID(),
    owner = randomUUID(),
    group = randomUUID(),
    password = randomUUID(),
    email = 'demo@example.test';
  const schools = [
    {
      id: school,
      groupId: group,
      name: 'Test Academy',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
      maxStudents: 200,
      studentCount: 80,
      classCount: 4,
      staffCount: 6,
    },
  ];
  let registryCalls = 0,
    writeCalls = 0,
    fail = false,
    delayRegistry = false;
  const bridge = http.createServer((req, res) => {
    const route = req.url.split('?')[0].replace('/v1/internal/platform', '');
    res.setHeader('Content-Type', 'application/json');
    if (route === '/registry') {
      registryCalls++;
      if (delayRegistry) {
        setTimeout(() => res.end(JSON.stringify({ schools, modules: [], history: [] })), 300);
        return;
      }
    }
    if (req.method !== 'GET') writeCalls++;
    if (fail) {
      res.statusCode = 401;
      res.end('{}');
      return;
    }
    const payload = {
      '/registry': { schools, modules: [], history: [] },
      '/schools': schools,
      '/support-tickets/stats': { openCount: 2, urgentCount: 1, inProgressCount: 3, totalCount: 5 },
      '/support-tickets': { tickets: [], totalPages: 0 },
    };
    res.end(JSON.stringify(payload[route] || []));
  });
  const apiPort = await port(),
    dbPort = await port(),
    bridgePort = await listen(bridge);
  const socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: dbPort, maxConnections: 10 });
  let child;
  t.after(async () => {
    child?.kill();
    bridge.closeAllConnections();
    bridge.close();
    await socket.stop();
    await db.close();
  });
  await t.test('apply both migrations and validate grants', async () => {
    await db.exec('CREATE ROLE veyho_platform_app LOGIN');
    for (const dir of ['20261225000000_platform', '20261226000000_subscriptions'])
      await db.exec(fs.readFileSync(path.join(root, 'prisma/migrations', dir, 'migration.sql'), 'utf8'));
    const result = await db.query(
      "select has_table_privilege('veyho_platform_app','license_revisions','DELETE') as del,has_column_privilege('veyho_platform_app','platform_owners','updated_at','UPDATE') as upd",
    );
    assert.deepEqual(result.rows, [{ del: false, upd: true }]);
  });
  await db.query(
    "insert into platform_owners(id,first_name,last_name,email,password_hash,updated_at) values($1,'Portal','Tester',$2,$3,now())",
    [owner, email, await bcrypt.hash(password, 4)],
  );
  await socket.start();
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });
  child = spawn(process.execPath, [path.join(root, 'dist/index.js')], {
    cwd: __dirname,
    env: {
      ...process.env,
      PORT: String(apiPort),
      JWT_PRIVATE_KEY: keys.privateKey,
      JWT_PUBLIC_KEY: keys.publicKey,
      PLATFORM_DATABASE_URL: 'postgresql://postgres@127.0.0.1:' + dbPort + '/postgres',
      CAMPUS_API_ORIGIN: 'http://127.0.0.1:' + bridgePort,
      PLATFORM_BRIDGE_SECRET: randomUUID() + randomUUID(),
      ADMIN_WEB_ORIGINS: 'http://127.0.0.1:5174',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const base = 'http://127.0.0.1:' + apiPort + '/v1';
  let token = '';
  async function call(url, status = 200, body) {
    const r = await fetch(base + url, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const value = await r.json();
    assert.equal(r.status, status, url + ' ' + (value.error || r.status));
    return value;
  }
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(base + '/auth/me');
      break;
    } catch {
      await wait(100);
    }
  }
  const login = () => call('/auth/login', 200, { email, password });
  await t.test('owner authentication and protected routes', async () => {
    await call('/subscriptions', 401);
    await call('/auth/login', 401, { email, password: 'wrong' });
    token = (await login()).accessToken;
    assert.equal((await call('/auth/me')).user.id, owner);
  });
  await t.test('manual registry sync and snapshot', async () => {
    await call('/operations/sync', 202, {});
    for (let i = 0; i < 40; i++) {
      if ((await call('/operations')).registry.lastSuccess) break;
      await wait(100);
    }
    assert.equal(registryCalls, 1);
    assert.equal((await call('/subscriptions')).schools[0].state, 'Unassigned');
  });
  const plan = { name: 'Standard', price: '1200.50', months: 1, seats: 200 };
  let id;
  await t.test('reject invalid prices and duplicate plans', async () => {
    await call('/subscriptions/plans', 400, { ...plan, price: '-1' });
    id = (await call('/subscriptions/plans', 201, plan)).id;
    await call('/subscriptions/plans', 409, { ...plan, name: 'standard' });
  });
  const license = (action, revision, note = '', startDate) =>
    call('/subscriptions/licenses', 201, {
      action,
      revision,
      note,
      startDate,
      schoolId: school,
      planId: id,
    });
  const today = (await call('/subscriptions')).today.slice(0, 10);
  await t.test('schedule, reject stale revision and require cancellation reason', async () => {
    const scheduled = await license('Assign', 0, '', '2099-01-31');
    assert.equal(scheduled.end.slice(0, 10), '2099-02-28');
    assert.equal((await call('/subscriptions')).schools[0].state, 'Scheduled');
    for (const [revision, note, code] of [
      [0, 'stale', 409],
      [1, '', 400],
    ])
      await call('/subscriptions/licenses', code, {
        schoolId: school,
        planId: id,
        revision,
        action: 'Cancel',
        note,
      });
    await license('Cancel', 1, 'Schedule change');
  });
  await t.test('activate, retire, renew and preserve history', async () => {
    const active = await license('Assign', 2, '', today);
    await call('/subscriptions/plans/' + id + '/retire', 200, {});
    const renewal = await license('Renew', 3);
    assert.ok(renewal.end > active.end);
    const history = await call('/subscriptions/history/' + school);
    assert.deepEqual(
      history.map((h) => h.action),
      ['Renew', 'Assign', 'Cancel', 'Assign'],
    );
    assert.equal(history[0].owner, 'Portal Tester');
  });
  await t.test('bridge failures preserve sessions and record only one write', async () => {
    fail = true;
    try {
      await call('/platform/notifications', 502, {});
    } finally {
      fail = false;
    }
    assert.equal(writeCalls, 1);
    await call('/auth/me');
    assert.equal((await call('/operations?result=failed')).actions[0].status, 401);
  });
  await t.test('Campus unresolved ticket filter and pagination', async () => {
    const { ticketRoutes } = require(
      path.join(campus, 'apps/api/dist/platform-bridge/support-tickets.js'),
    );
    const router = require('express')();
    let args;
    ticketRoutes(router, {
      supportTicket: {
        findMany: async (a) => {
          args = a;
          return [];
        },
        count: async () => 55,
      },
    });
    const server = http.createServer(router);
    const n = await listen(server);
    try {
      const r = await fetch(
        'http://127.0.0.1:' + n + '/support-tickets?status=UNRESOLVED&priority=URGENT&page=2&limit=25',
      );
      assert.equal((await r.json()).totalPages, 3);
      assert.equal(args.skip, 25);
      assert.deepEqual(args.where, { status: { in: ['OPEN', 'IN_PROGRESS'] }, priority: 'URGENT' });
    } finally {
      server.close();
    }
  });
  await t.test('Campus staff totals count a multi-role staff member once', async () => {
    const { campusRoutes } = require(path.join(campus, 'apps/api/dist/platform-bridge/routes.js'));
    const router = require('express')();
    await db.exec('CREATE TABLE staff_school_roles(school_id uuid,staff_id uuid,role text)');
    await db.query(
      "INSERT INTO staff_school_roles VALUES ($1,$2,'teacher'),($1,$2,'admin'),($1,$3,'teacher')",
      [school, randomUUID(), randomUUID()],
    );
    campusRoutes(
      router,
      {
        school: {
          findMany: async () => [
            { ...schools[0], staffRoles: [], _count: { students: 80, classes: 4 } },
          ],
        },
        $queryRaw: async (sql) => (await db.query(sql.join(''))).rows,
      },
      {},
    );
    const server = http.createServer(router),
      n = await listen(server);
    try {
      const r = await fetch('http://127.0.0.1:' + n + '/schools');
      assert.equal((await r.json())[0].staffCount, 2);
    } finally {
      server.close();
    }
  });
  await t.test('browser sign-in, operations, plans, license history and mobile layout', async () => {
    const { chromium } = require(path.join(campus, 'scripts/demo-videos/node_modules/playwright-core'));
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(6000);
      await page.route('**/*', async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.pathname.startsWith('/v1/')) {
          const headers = {
            'access-control-allow-origin': 'http://127.0.0.1:5174',
            'access-control-allow-credentials': 'true',
            'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
            'access-control-allow-headers': 'authorization,content-type',
          };
          if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
          const resp = await fetch(base + url.pathname.slice(3) + url.search, {
            method: req.method(),
            headers: {
              'content-type': 'application/json',
              authorization: req.headers().authorization || '',
            },
            body: req.postData() || undefined,
          });
          return route.fulfill({
            status: resp.status,
            headers,
            contentType: 'application/json',
            body: await resp.text(),
          });
        }
        if (url.origin !== 'http://127.0.0.1:5174') return route.abort();
        const file =
          url.pathname.startsWith('/assets/') || url.pathname === '/favicon.svg'
            ? url.pathname
            : 'index.html';
        return route.fulfill({ path: path.join(root, '../dist', file) });
      });
      const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
      await page.goto('http://127.0.0.1:5174/login');
      await page.locator('input[type=email]').fill(email);
      await page.locator('#password').fill(password);
      await button('Sign in').click();
      await page.getByText('Platform overview').waitFor();
      await page.getByRole('link', { name: 'Operations', exact: true }).click();
      await page.getByText('Failed (401)').waitFor();
      await page.getByRole('link', { name: 'Subscriptions', exact: true }).click();
      await button('History').click();
      const dialog = page.locator('dialog[open]');
      await dialog
        .getByText(/Renew.*Standard/)
        .first()
        .waitFor();
      await button('Close', dialog).click();
      await button('Create plan').click();
      await dialog.locator('[name=name]').fill('Browser plan');
      await dialog.locator('[name=price]').fill('999');
      await button('Create plan', dialog).click();
      await page.getByText('Changes saved.').waitFor();
      await button('Plans').click();
      await page.getByText('Browser plan').waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
      await button('Licenses').click();
      await button('Renew').click();
      await dialog.getByText(/Valid through/).waitFor();
      await button('Back', dialog).click();
      assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  await t.test('concurrent renewals commit exactly once', async () => {
    const body = { action: 'Renew', schoolId: school, planId: id, revision: 4, note: '' };
    const results = await Promise.all(
      [1, 2].map(() =>
        fetch(base + '/subscriptions/licenses', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await call('/subscriptions/history/' + school)).length, 5);
  });
  await t.test('leap February renewal keeps the original anniversary', async () => {
    const sid = randomUUID();
    await db.query(
      "insert into school_registry(id,group_id,name,status,created_at,updated_at) values($1,$2,'Leap','ACTIVE',now(),now())",
      [sid, group],
    );
    await db.query(
      "insert into license_revisions(id,school_id,plan_id,revision,action,start,\"end\",note,owner_id) values($1,$2,$3,1,'Assign','2024-01-31','2096-02-29','',$4)",
      [randomUUID(), sid, id, owner],
    );
    const r = await call('/subscriptions/licenses', 201, {
      action: 'Renew',
      schoolId: sid,
      planId: id,
      revision: 1,
      note: '',
    });
    assert.equal(r.end.slice(0, 10), '2096-03-30');
  });
  await t.test('reject overlapping sync and recover automatically after one failed read', async () => {
    delayRegistry = true;
    await call('/operations/sync', 202, {});
    await call('/operations/sync', 409, {});
    delayRegistry = false;
    await wait(600);
    fail = true;
    await call('/operations/sync', 202, {});
    for (let i = 0; i < 20; i++) {
      if ((await call('/operations')).registry.retryAt) break;
      await wait(100);
    }
    fail = false;
    const before = await call('/operations');
    assert.ok(before.registry.retryAt);
    await wait(15500);
    const after = await call('/operations');
    assert.ok(after.registry.lastSuccess > before.registry.lastFailure);
    assert.equal(writeCalls, 1);
  });
  await t.test('cancel, block retired assignment and invalidate other sessions', async () => {
    await license('Cancel', 5, 'End contract');
    await call('/subscriptions/licenses', 409, {
      schoolId: school,
      planId: id,
      revision: 6,
      action: 'Assign',
      startDate: today,
      note: '',
    });
    const other = (await login()).accessToken;
    await call('/auth/logout-all', 200, {});
    await call('/auth/me', 401);
    token = other;
    await call('/subscriptions', 401);
  });
  await t.test('disabled owners and login throttling', async () => {
    token = (await login()).accessToken;
    await db.query("UPDATE platform_owners SET status='disabled' WHERE id=$1", [owner]);
    await call('/operations', 401);
    for (let i = 0; i < 11; i++) {
      const r = await fetch(base + '/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (r.status === 429) {
        assert.ok(r.headers.get('retry-after'));
        return;
      }
      assert.equal(r.status, 401);
    }
    assert.fail('No throttle');
  });
});
