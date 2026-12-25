import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.PLATFORM_DATABASE_URL;
if (!connectionString || new URL(connectionString).pathname === '/campus') {
  throw new Error('Configure a dedicated PLATFORM_DATABASE_URL');
}
const pool = new Pool({
  connectionString,
  max: process.env.ADMIN_SINGLE_CONNECTION === '1' ? 1 : 5,
  connectionTimeoutMillis: 10000,
});
const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({ adapter });

export default prisma;
