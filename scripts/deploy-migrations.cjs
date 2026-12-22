const { spawnSync } = require('node:child_process')

const isVercelBuild = process.env.VERCEL === '1' || process.env.VERCEL === 'true'
const vercelEnvironment = process.env.VERCEL_ENV || 'unknown'
const isProductionDeployment = vercelEnvironment === 'production'
const isPreviewDeployment = vercelEnvironment === 'preview' || (isVercelBuild && !isProductionDeployment)
const allowPreviewMigration = process.env.PRISMA_MIGRATE_PREVIEW === 'true'

console.log(`Prisma migration guard: VERCEL=${isVercelBuild} VERCEL_ENV=${vercelEnvironment}`)

if (isPreviewDeployment && !allowPreviewMigration) {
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
