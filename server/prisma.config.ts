import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const url = process.env.PLATFORM_MIGRATION_URL || process.env.PLATFORM_DATABASE_URL;
if (url && new URL(url).pathname === '/campus') throw new Error('Refusing to use campus for platform migrations');
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(url && { datasource: { url } }),
});
