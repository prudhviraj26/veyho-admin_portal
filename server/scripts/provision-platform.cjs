// One-time bootstrap for a fresh admin database. Run from server/ with both backends stopped.
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const { Client } = require('pg');
const dotenv = require('dotenv');
const { spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const campusFile = '../../veyho-school_web_app/apps/api/.env';
const adminFile = '.env';
const read = path => fs.readFileSync(path, 'utf8');
const files = [adminFile, campusFile].map(read);
const [admin, school] = files.map(text => dotenv.parse(text));
const source = new URL(school.DATABASE_URL);
if (source.pathname !== '/campus' || admin.PLATFORM_DATABASE_URL || school.PLATFORM_BRIDGE_SECRET ||
    admin.PLATFORM_BRIDGE_SECRET || !admin.DATABASE_URL || new URL(admin.DATABASE_URL).host !== source.host)
  throw new Error('Expected unconfigured platform and campus on the same host');
source.searchParams.set('sslmode', 'verify-full');
const target = new URL(source);
target.pathname = '/admin';
const connect = url => new Client({ connectionString: url.href, connectionTimeoutMillis: 15000 });
const tables = [
  ['platform_owners','platform_owners','id,first_name,last_name,email,password_hash,status,created_at,updated_at'],
  ['schools','school_registry','id,group_id,name,status,max_students,created_at,updated_at'],
  ['school_module_entitlements','module_entitlements','id,school_id,module_key,is_enabled,updated_at'],
  ['school_status_history','school_status_history','id,school_id,from_status,to_status,changed_by,reason,changed_at,metadata'],
];
async function main() {
  const from = connect(source), to = connect(target);
  try {
    await from.connect();
    await to.connect();
    const existing = await to.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");
    if (existing.rows.some(r => !['_prisma_migrations', 'platform_actions', 'subscription_plans', 'license_revisions', ...tables.map(t => t[1])].includes(r.tablename)))
      throw Error('Unexpected target tables');
    if ((await to.query("SELECT 1 FROM pg_roles WHERE rolname='veyho_platform_app'")).rowCount)
      throw Error('Role already exists');
    const deployed = spawnSync(process.execPath, ['node_modules/prisma/build/index.js','migrate','deploy'], {
      env: { ...process.env, PLATFORM_MIGRATION_URL: target.href }, encoding: 'utf8',
    });
    if (deployed.status !== 0) throw Error('Prisma deploy failed');
    console.log('Platform migration applied');
    await from.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await to.query('BEGIN');
    const password = randomBytes(36).toString('hex');
    const secret = randomBytes(48).toString('hex');
    await to.query("CREATE ROLE veyho_platform_app LOGIN PASSWORD '" + password + "'");
    await to.query(`
GRANT SELECT, INSERT ON invoices, collections TO veyho_platform_app;
GRANT USAGE ON SEQUENCE invoices_number_seq TO veyho_platform_app;
GRANT SELECT, INSERT, UPDATE ON portal_settings, portal_members, second_factors TO veyho_platform_app;
GRANT SELECT, INSERT ON corrections TO veyho_platform_app;
GRANT USAGE ON SEQUENCE corrections_number_seq TO veyho_platform_app;
GRANT SELECT, INSERT, UPDATE ON checkouts, renewal_notices TO veyho_platform_app;
      GRANT CONNECT ON DATABASE admin TO veyho_platform_app;
      GRANT USAGE ON SCHEMA public TO veyho_platform_app;
      GRANT SELECT ON platform_owners TO veyho_platform_app;
      GRANT SELECT, INSERT, UPDATE(retired_at, retired_by) ON subscription_plans TO veyho_platform_app;
      GRANT SELECT, INSERT ON license_revisions TO veyho_platform_app;
      GRANT UPDATE(updated_at) ON platform_owners TO veyho_platform_app;
      GRANT SELECT, INSERT, UPDATE ON school_registry, module_entitlements TO veyho_platform_app;
      GRANT SELECT, INSERT ON school_status_history TO veyho_platform_app;
      GRANT SELECT, INSERT, UPDATE(status) ON platform_actions TO veyho_platform_app;
    `);
    for (const [origin, dest, fields] of tables) {
      if ((await to.query('SELECT 1 FROM '+dest+' LIMIT 1')).rowCount) throw Error('Nonempty target');
      const {rows} = await from.query('SELECT '+fields+' FROM '+origin+' ORDER BY id');
      if (origin === 'platform_owners' && !rows.some(r=>r.status==='active')) throw Error('No active owner');
      const cols = fields.split(',');
      for (const row of rows) {
        const params = cols.map((_,i)=>'$'+(i+1)).join(',');
        await to.query('INSERT INTO '+dest+' ('+fields+') VALUES ('+params+')', cols.map(k =>
          k==='metadata' && row[k] != null ? JSON.stringify(row[k]) : row[k]));
      }
      const copied = await to.query('SELECT '+fields+' FROM '+dest+' ORDER BY id');
      if (!isDeepStrictEqual(rows,copied.rows)) throw Error('Copy mismatch');
      console.log(dest, rows.length, 'rows verified');
    }
    const runtime = new URL(target);
    runtime.username='veyho_platform_app';
    runtime.password=password;
    const adminEnv=files[0].replace(/^DATABASE_URL\s*=.*$/m, 'PLATFORM_DATABASE_URL="'+runtime.href+'"');
    if (dotenv.parse(adminEnv).DATABASE_URL || dotenv.parse(adminEnv).PLATFORM_DATABASE_URL !== runtime.href)
      throw Error('Invalid local configuration');
    if (read(adminFile)!==files[0] || read(campusFile)!==files[1]) throw Error('Config changed during copy');
    const extra='\nPLATFORM_BRIDGE_SECRET='+secret+'\n';
    const staged=adminFile+'.cutover';
    fs.writeFileSync(staged, adminEnv+extra+'CAMPUS_API_ORIGIN=http://127.0.0.1:'+(school.PORT||3000)+'\n', {flag:'wx',mode:0o600});
    await from.query('COMMIT');
    await to.query('COMMIT');
    fs.appendFileSync(campusFile, extra);
    fs.renameSync(staged,adminFile);
    console.log('Local platform settings installed');
  } finally { await Promise.allSettled([from.end(),to.end()]); }
}
main().catch(e=>{console.error('Provisioning stopped', e.code || (e.constructor===Error && e.message.length<50 ? e.message : e.name));process.exitCode=1;});
