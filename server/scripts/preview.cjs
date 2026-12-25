// Disposable local demo. Never load a production database URL or reuse a signing key.
const { PGlite, PGLiteSocketServer, listen, port, wait } = require('./isolated.cjs');
const { randomBytes, randomUUID, generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs'),
  http = require('node:http'),
  path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const web = path.resolve(root, '..');
const bcrypt = require('bcrypt');
let api;
async function start() {
  const db = await PGlite.create();
  const migrations = path.join(root, 'prisma/migrations');
  for (const dir of fs
    .readdirSync(migrations)
    .filter((d) => /^\d+_/.test(d))
    .sort())
    await db.exec(fs.readFileSync(path.join(migrations, dir, 'migration.sql'), 'utf8'));
  const owner = randomUUID(),
    password = randomBytes(15).toString('base64url'),
    email = 'demo@example.test',
    groupId = randomUUID();
  await db.query(
    "INSERT INTO platform_owners(id,first_name,last_name,email,password_hash,updated_at) VALUES ($1,'Preview','Owner',$2,$3,now())",
    [owner, email, await bcrypt.hash(password, 10)],
  );
  const schools = [
    'Riverbend Academy',
    'Meadow Park School',
    'Hillside High',
    'Willow International',
  ].map((name, i) => ({
    id: randomUUID(),
    name,
    groupId,
    status: 'ACTIVE',
    maxStudents: 500,
    studentCount: 90 + i * 43,
    classCount: 10,
    staffCount: 20,
    createdAt: new Date(Date.now() - i * 32 * 86400000),
    updatedAt: new Date(),
  }));
  const plan = randomUUID();
  await db.query(
    "INSERT INTO subscription_plans(id,name,months,price,seats,created_by) VALUES ($1,'Annual',12,24000,500,$2)",
    [plan, owner],
  );
  for (const [i, s] of schools.entries()) {
    await db.query(
      "INSERT INTO school_registry(id,name,group_id,status,created_at,updated_at,max_students) VALUES ($1,$2,$3,'ACTIVE',$4,now(),500)",
      [s.id, s.name, groupId, s.createdAt],
    );
    if (i === 3) continue;
    await db.query(
      `INSERT INTO license_revisions(id,school_id,plan_id,revision,action,start,"end",note,owner_id)
 VALUES ($1,$2,$3,1,'Assign',current_date+$4::int-364,current_date+$4::int,'Preview',$5)`,
      [randomUUID(), s.id, plan, [15, 100, -7][i], owner],
    );
  }
  const previewPort = process.argv.includes('--smoke') ? await port() : 5185;
  const origin = 'http://127.0.0.1:' + previewPort;
  const dbPort = await port();
  const socket = new PGLiteSocketServer({ db, port: dbPort, host: '127.0.0.1', maxConnections: 10 });
  await socket.start();
  const bridge = http.createServer((req, res) => {
    const route = req.url.split('?')[0].replace('/v1/internal/platform', '');
    const response = {
      '/schools': schools,
      '/registry': { schools, modules: [], history: [] },
      '/support-tickets/stats': { openCount: 0, urgentCount: 0, totalCount: 0, inProgressCount: 0 },
      '/support-tickets': { tickets: [], totalPages: 0 },
      '/adoption': schools.map((s, i) => ({ id: s.id, name: s.name, staff: 20, recent: 18 - i * 3 })),
    };
    res.setHeader('Content-Type', 'application/json');
    if (req.method !== 'GET') {
      res.statusCode = 403;
      res.end(JSON.stringify({ error: 'Campus changes are disabled in preview.' }));
      return;
    }
    res.end(JSON.stringify(response[route] || []));
  });
  const bridgePort = await listen(bridge),
    apiPort = await port();
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });
  const apiOrigin = 'http://127.0.0.1:' + apiPort;
  api = spawn(process.execPath, [path.join(root, 'dist/index.js')], {
    cwd: __dirname,
    env: {
      ADMIN_SINGLE_CONNECTION: '1',
      SystemRoot: process.env.SystemRoot || '',
      PORT: String(apiPort),
      ADMIN_BIND_HOST: '127.0.0.1',
      ADMIN_WEB_ORIGINS: origin,
      JWT_PRIVATE_KEY: keys.privateKey,
      JWT_PUBLIC_KEY: keys.publicKey,
      PORTAL_MFA_KEY: randomBytes(32).toString('base64'),
      PLATFORM_DATABASE_URL: 'postgresql://postgres@127.0.0.1:' + dbPort + '/postgres',
      CAMPUS_API_ORIGIN: 'http://127.0.0.1:' + bridgePort,
      PLATFORM_BRIDGE_SECRET: randomUUID() + randomUUID(),
    },
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  api.on('exit', () => process.exit(1));
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(apiOrigin + '/v1/auth/me')).status === 401) break;
    } catch {}
    if (i === 79) throw Error('Preview API did not start');
    await wait(100);
  }
  process.chdir(web);
  process.env.VITE_API_URL = '/v1';
  const vite = await import(pathToFileURL(path.join(web, 'node_modules/vite/dist/node/index.js')).href);
  const app = await vite.createServer({
    root: web,
    mode: 'preview',
    envDir: false,
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/v1') },
    server: {
      host: '127.0.0.1',
      port: previewPort,
      strictPort: true,
      proxy: { '/v1': apiOrigin },
      fs: { deny: ['**/.env', '**/.env.*', '**/*.{crt,pem}', '**/.git/**', '**/server/**'] },
    },
  });
  await app.listen();
  console.log('Disposable preview at ' + origin);
  if (process.argv.includes('--smoke')) {
    const r = await fetch(origin + '/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const { accessToken } = await r.json();
    const b = await fetch(origin + '/v1/business/billing', {
      headers: { authorization: 'Bearer ' + accessToken },
    });
    if ((await b.json()).terms.length !== 3) throw Error('Preview seed failed');
    const { chromium } = require(
      path.resolve(web, '../veyho-school_web_app/scripts/demo-videos/node_modules/playwright-core'),
    );
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
      const page = await browser.newPage();
      page.on('pageerror', (e) => console.error(e.message));
      page.on('response', (r) => {
        if (r.status() >= 400) console.error(new URL(r.url()).pathname, r.status());
      });
      page.setDefaultTimeout(12000);
      await page.route('**/*', (r) =>
        new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
      );
      await page.goto(origin + '/');
      await page.locator('input[type=email]').fill(email);
      await page.locator('#password').fill(password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByRole('link', { name: 'Billing', exact: true }).click();
      await page.getByRole('button', { name: 'Issue invoice' }).click();
      await page.locator('dialog[open] select').selectOption({ index: 1 });
      await page.getByRole('button', { name: 'Confirm invoice' }).click();
      await page.getByText('Invoice issued.').waitFor();
      await page.getByRole('button', { name: 'Record payment' }).click();
      await page.locator('dialog[open] input[name=reference]').fill('SAMPLE');
      await page.getByRole('button', { name: 'Confirm payment' }).click();
      await page.getByText('Payment recorded.').waitFor();
      const invoice = page.getByRole('button', { name: 'VY-000001' });
      const dialog = page.locator('dialog[open]');
      await invoice.click();
      await page.emulateMedia({ media: 'print' });
      const printed = await page.locator('body').innerText();
      if (
        !printed.includes('VY-000001') ||
        !printed.includes('SAMPLE') ||
        printed.includes('Review renewals') ||
        printed.includes('Reverse payment')
      )
        throw Error('Print layout contains navigation or lacks invoice details');
      const pdf = await page.pdf({ format: 'A4' });
      if (!pdf.length) throw Error('Empty invoice PDF');
      await page.emulateMedia({ media: 'screen' });
      await dialog.getByRole('button', { name: 'Reverse payment' }).click();
      await dialog.locator('textarea').fill('Preview correction');
      await dialog.getByRole('button', { name: 'Confirm reversal' }).click();
      await page.getByRole('button', { name: 'Record payment' }).waitFor();
      await invoice.click();
      await dialog.getByRole('button', { name: 'Void invoice' }).click();
      await dialog.locator('textarea').fill('Preview void');
      await dialog.getByRole('button', { name: 'Confirm void' }).click();
      await page.getByRole('cell', { name: 'Void', exact: true }).waitFor();
      await page.getByRole('link', { name: 'Insights', exact: true }).click();
      await page.getByText('18 of 20').waitFor();
      await page.getByRole('link', { name: 'Settings', exact: true }).click();
      await page.getByText('Invoice issuer').waitFor();
      await page.getByRole('link', { name: 'Security', exact: true }).click();
      await page.getByText('Set up authenticator').waitFor();
    } finally {
      await browser.close();
    }
    console.log('Preview browser workflow passed');
    process.exit(0);
  }
  console.log('Sign in with', email, 'and temporary password', password);
  console.log('Ctrl+C stops the preview and discards its data.');
}
process.on('exit', () => api?.kill());
process.on('SIGINT', () => process.exit(0));
start().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
