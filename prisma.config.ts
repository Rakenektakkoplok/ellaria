import 'dotenv/config'
import { defineConfig } from 'prisma/config'

const migrationDatabaseUrl =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DIRECT_URL ??
  process.env.DATABASE_URL

// Generation also runs in Cloudflare's build environment, where database
// secrets are intentionally not required. The placeholder is never used for
// a migration: scripts/deploy-migrations.cjs enforces a real direct URL first.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: migrationDatabaseUrl ?? 'postgresql://build:build@127.0.0.1:5432/ellaria',
  },
})
