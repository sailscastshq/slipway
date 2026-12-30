const { test } = require('sounding')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const contract = require('../../../../api/lib/external-postgresql')

const dsn = 'postgresql://fixture:fixture-password@ep-sample.example.test/app'

test('Neon-style URL strengthens TLS and retains required channel binding', ({
  expect
}) => {
  const config = contract.parse({
    dsn: dsn + '?sslmode=require&channel_binding=require'
  })
  expect(config.sslMode).toBe('verify-full')
  expect(config.channelBinding).toBe('require')
  expect(contract.connectionUrl(config)).toContain(
    '?sslmode=verify-full&channel_binding=require'
  )
  expect(contract.serviceFile(config)).toContain('sslmode=verify-full\n')
  expect(contract.serviceFile(config)).toContain('channel_binding=require\n')
  assert.equal(contract.serviceFile(config).includes('fixture-password'), false)
  for (const input of [
    { dsn: dsn + '?channel_binding=unknown' },
    { dsn: dsn + '?channel_binding=require&channel_binding=prefer' },
    { dsn: dsn + '?sslmode=require&sslmode=verify-full' },
    {
      dsn: dsn + '?sslmode=verify-full',
      sslMode: 'require',
      allowInsecure: true
    },
    {
      dsn: dsn + '?channel_binding=require',
      sslMode: 'disable',
      allowInsecure: true
    },
    { dsn: dsn + '?options=anything' }
  ]) {
    assert.throws(() => contract.parse(input), {
      code: 'EXTERNAL_CONFIGURATION'
    })
  }
  const legacy = contract.parse({ dsn })
  expect(contract.connectionUrl(legacy)).toContain('?sslmode=verify-full')
  expect(contract.connectionUrl(legacy).includes('channel_binding')).toBe(false)
  expect(contract.serviceFile(legacy).includes('channel_binding')).toBe(false)
  expect(contract.normalize({ message: 'channel binding required' }).code).toBe(
    'EXTERNAL_TLS'
  )
})

test('external client selection preserves old dump format and supports PostgreSQL 18', ({
  expect
}) => {
  expect(contract.clientVersionFor({})).toBe('18')
  expect(
    contract.clientVersionFor({ imageMetadata: { clientVersion: '17' } })
  ).toBe('17')
  for (const version of [140000, 150001, 160002, 170003, 179999]) {
    expect(contract.supportsServerVersion(version)).toBe(true)
    expect(
      contract.clientVersionFor({
        externalVerification: { serverVersion: version }
      })
    ).toBe('17')
  }
  for (const version of [180000, 180003, 189999]) {
    expect(contract.supportsServerVersion(version)).toBe(true)
    expect(
      contract.clientVersionFor({
        externalVerification: { serverVersion: version }
      })
    ).toBe('18')
  }
  for (const version of [139999, 190000, '180000', null]) {
    expect(contract.supportsServerVersion(version)).toBe(false)
  }
})

test(
  'a provider upgrade re-pins the PostgreSQL 18 client before verified backup',
  {
    world: {
      name: 'configured-slipway',
      context: { deploymentTarget: { slug: 'external-neon-client' } }
    }
  },
  async ({ sails, world, expect }) => {
    const root = await fs.mkdtemp(
      path.join(os.tmpdir(), 'slipway-neon-client-')
    )
    const docker = path.join(root, 'docker')
    const versionPath = path.join(root, 'server-version')
    const historyPath = path.join(root, 'history')
    const originalDocker = sails.config.docker?.binaryPath
    const reference17 = 'postgres@sha256:' + 'a'.repeat(64)
    const reference18 = 'postgres@sha256:' + 'b'.repeat(64)
    await fs.writeFile(versionPath, '180003')
    // Local subprocess double: it validates the service file streamed over
    // stdin, records only non-secret runtime evidence, and mimics version
    // reporting independently of the client image. No real Docker or network.
    await fs.writeFile(
      docker,
      [
        '#!/usr/bin/env node',
        "const fs = require('node:fs')",
        'const args = process.argv.slice(2)',
        `const versionPath = ${JSON.stringify(versionPath)}`,
        `const historyPath = ${JSON.stringify(historyPath)}`,
        `const refs = { 17: '${reference17}', 18: '${reference18}' }`,
        "if (args[0] === 'pull' || args[0] === 'rm') process.exit(0)",
        "if (args[0] === 'image' && args[1] === 'inspect') {",
        "  const tag = args[2].split(':')[1]",
        '  process.stdout.write(JSON.stringify([{ RepoDigests: [refs[tag]] }]))',
        '  process.exit(0)',
        '}',
        "if (args[0] !== 'run') process.exit(2)",
        "const config = Buffer.from(fs.readFileSync(0, 'utf8').split('\\n')[0], 'base64').toString()",
        "if (!config.includes('sslmode=verify-full\\n') || !config.includes('channel_binding=require\\n')) process.exit(3)",
        "if (args.join(' ').includes('fixture-password')) process.exit(4)",
        "const client = args.includes(refs[18]) ? '18' : args.includes(refs[17]) ? '17' : 'unknown'",
        "const operation = args.includes('pg_dump') ? 'dump' : 'verify'",
        "fs.appendFileSync(historyPath, JSON.stringify({ client, operation }) + '\\n')",
        "if (operation === 'dump') process.stdout.write('PGDMP')",
        'else process.stdout.write(JSON.stringify({version: Number(fs.readFileSync(versionPath)), canDump: true}))'
      ].join('\n') + '\n',
      { mode: 0o700 }
    )
    sails.config.docker = sails.config.docker || {}
    sails.config.docker.binaryPath = docker
    try {
      const service = await world.create('service').with({
        environment: world.current.environments.production.id,
        name: 'external-db',
        type: 'postgresql',
        version: 'external',
        managementMode: 'external',
        status: 'reachable',
        externalConnection: contract.parse({
          dsn: dsn + '?sslmode=require&channel_binding=require'
        }),
        imageReference: reference17,
        imageMetadata: { clientVersion: '17' },
        externalVerification: { serverVersion: 170005 }
      })
      const verify = () =>
        sails.helpers.service.verifyExternal(String(service.id))
      const first = await verify()
      expect(first.status).toBe('reachable')
      expect(first.serverVersion).toBe(180003)
      const afterUpgrade = await sails.models.service.findOne({
        id: service.id
      })
      expect(afterUpgrade.imageReference).toBe(reference18)
      expect(afterUpgrade.imageMetadata.clientVersion).toBe('18')
      await sails.helpers.service.runExternalClient.with({
        serviceId: String(service.id),
        operation: 'dump'
      })

      // In case the connection points to an older server later, verify the
      // server's actual major and retain the existing 17 dump compatibility.
      await fs.writeFile(versionPath, '170005')
      expect((await verify()).status).toBe('reachable')
      await sails.helpers.service.runExternalClient.with({
        serviceId: String(service.id),
        operation: 'dump'
      })
      const afterDowngrade = await sails.models.service.findOne({
        id: service.id
      })
      expect(afterDowngrade.imageReference).toBe(reference17)
      expect(afterDowngrade.imageMetadata.clientVersion).toBe('17')

      await fs.writeFile(versionPath, '190000')
      expect((await verify()).code).toBe('EXTERNAL_VERSION')
      assert.deepEqual(
        (await fs.readFile(historyPath, 'utf8'))
          .trim()
          .split('\n')
          .map(JSON.parse),
        [
          { client: '17', operation: 'verify' },
          { client: '18', operation: 'verify' },
          { client: '18', operation: 'dump' },
          { client: '18', operation: 'verify' },
          { client: '17', operation: 'dump' },
          { client: '17', operation: 'verify' }
        ]
      )
    } finally {
      if (originalDocker === undefined) delete sails.config.docker.binaryPath
      else sails.config.docker.binaryPath = originalDocker
      await fs.rm(root, { recursive: true, force: true })
    }
  }
)
