const { spawnSync } = require('node:child_process')

const isVercelBuild = process.env.VERCEL === '1' || process.env.VERCEL === 'true'
const vercelEnvironment = process.env.VERCEL_ENV || process.env.VERCEL_TARGET_ENV || 'unknown'
console.log(`Prisma migration guard: VERCEL=${isVercelBuild} VERCEL_ENV=${vercelEnvironment}`)

// Local builds and GitHub Actions validate the application without mutating
// a remote database. Database migrations are deployment-managed.
if (!isVercelBuild) {
  console.log('Skipping Prisma migrations outside Vercel; database migrations are deployment-managed.')
  process.exit(0)
}

// Preview deployments use isolated Neon branches, but migrations remain
// disabled until the Preview migration workflow is explicitly validated.
// This avoids concurrent preview builds racing to alter their branch schema.
if (vercelEnvironment === 'preview') {
  console.log('Skipping Prisma migrations on Vercel Preview; the isolated preview database is left unchanged.')
  process.exit(0)
}

if (vercelEnvironment !== 'production') {
  console.error(`Refusing to build because Vercel environment is not recognized: ${vercelEnvironment}. Set VERCEL_ENV or VERCEL_TARGET_ENV correctly.`)
  process.exit(1)
}

const directDatabaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL

if (!directDatabaseUrl) {
  console.error('DATABASE_URL_UNPOOLED (or the legacy DIRECT_URL) is required for safe Prisma migrations.')
  process.exit(1)
}

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const result = spawnSync(command, ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DATABASE_URL_UNPOOLED: directDatabaseUrl },
})

if (result.error) {
  console.error('Failed to start Prisma migration command:', result.error)
  process.exit(1)
}

process.exit(result.status ?? 1)
