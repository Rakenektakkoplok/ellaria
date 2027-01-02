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
const migrationName = '20270101020000_add_story_highlights'

function runPrisma(args, options = {}) {
  return spawnSync(command, ['prisma', ...args], {
    stdio: options.capture ? 'pipe' : 'inherit',
    encoding: options.capture ? 'utf8' : undefined,
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL_UNPOOLED: directDatabaseUrl },
  })
}

// Recover only the known failed, idempotent migration. Any other failed
// migration remains a hard stop and must be reviewed manually.
const status = runPrisma(['migrate', 'status'], { capture: true })
const statusText = `${status.stdout || ''}\n${status.stderr || ''}`
const knownMigrationFailed =
  statusText.includes(migrationName) &&
  /failed migration|migration.*failed|failed.*migration/i.test(statusText)

if (knownMigrationFailed) {
  console.log(`Recovering failed migration ${migrationName} by marking it rolled back before its idempotent retry.`)
  const resolve = runPrisma(['migrate', 'resolve', '--rolled-back', migrationName])
  if (resolve.error || resolve.status !== 0) {
    console.error('Could not recover the known failed migration.')
    process.exit(resolve.status ?? 1)
  }
} else if (status.status !== 0 && /failed migration|migration.*failed|failed.*migration/i.test(statusText)) {
  console.error('A different Prisma migration is failed. Refusing automatic recovery.')
  process.exit(status.status ?? 1)
}

const result = runPrisma(['migrate', 'deploy'])
if (result.error) {
  console.error('Failed to start Prisma migration command:', result.error)
  process.exit(1)
}
process.exit(result.status ?? 1)
