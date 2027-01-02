import 'dotenv/config'
import { defineConfig } from 'prisma/config'

const migrationDatabaseUrl =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DIRECT_URL ??
  process.env.DATABASE_URL

if (!migrationDatabaseUrl) {
  throw new Error('DATABASE_URL_UNPOOLED, DIRECT_URL, or DATABASE_URL is required for Prisma CLI database operations.')
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: migrationDatabaseUrl,
  },
})
