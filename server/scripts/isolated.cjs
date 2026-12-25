const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http');
const { once } = require('node:events');
const campus = path.resolve(__dirname, '../../../veyho-school_web_app');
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
module.exports = { PGlite, PGLiteSocketServer, wait, listen, port };
