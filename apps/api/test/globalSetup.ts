import { execSync } from 'node:child_process';

/**
 * Integration tests need TEST_DATABASE_URL (a disposable database).
 * Migrations are applied once per run; each test file creates its own isolated barberías.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  });
}
