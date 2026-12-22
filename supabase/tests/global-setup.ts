import { Client } from 'pg'
import fs from 'node:fs'
import path from 'node:path'

const base = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/cyzor_test'

export default async function setup() {
  const url = new URL(base)
  const dbName = url.pathname.slice(1)
  if (!/test/.test(dbName) || !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('Refusing to reset a database that is not a local *test* database')
  }
  url.pathname = '/postgres'
  const admin = new Client({ connectionString: url.toString() })
  await admin.connect()
  await admin.query(`drop database if exists ${dbName} with (force)`)
  await admin.query(`create database ${dbName}`)
  await admin.end()

  const db = new Client({ connectionString: base })
  await db.connect()
  const dir = path.resolve(__dirname)
  await db.query(fs.readFileSync(path.join(dir, 'bootstrap.sql'), 'utf8'))
  const migDir = path.resolve(dir, '../migrations')
  for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.query(fs.readFileSync(path.join(migDir, f), 'utf8'))
  }
  await db.end()
}
