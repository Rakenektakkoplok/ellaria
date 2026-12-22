const { spawnSync } = require('node:child_process')

const isVercelBuild = process.env.VERCEL === '1' || process.env.VERCEL === 'true'
const vercelEnvironment = process.env.VERCEL_ENV || 'unknown'
const skipPreviewMigrations = process.env.PRISMA_MIGRATE_PREVIEW === 'true'

console.log(
  `Prisma migration guard: VERCEL=${isVercelBuild} VERCEL_ENV=${vercelEnvironment} PRISMA_MIGRATE_PREVIEW=${skipPreviewMigrations}`,
)

// GitHub Actions and local builds validate the application but must not mutate
// the shared Neon database. Production migrations are owned by Vercel only.
if (!isVercelBuild) {
  console.log('Skipping Prisma migrations outside Vercel; database migrations are deployment-managed.')
  process.exit(0)
}

// Preview deployments share the production Neon database, so never migrate
// from Preview. Production builds continue to run pending migrations.
if (vercelEnvironment === 'preview' || skipPreviewMigrations) {
  console.log('Skipping Prisma migrations on Vercel Preview to protect the shared production database.')
  process.exit(0)
}

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const result = spawnSync(command, ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

if (result.error) {
  console.error('Failed to start Prisma migration command:', result.error)
  process.exit(1)
}

process.exit(result.status ?? 1)
