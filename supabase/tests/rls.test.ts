import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/cyzor_test'
const db = new Client({ connectionString: url })

const ids = {
  admin: '00000000-0000-0000-0000-0000000000a1',
  alice: '00000000-0000-0000-0000-0000000000b1',
  bob: '00000000-0000-0000-0000-0000000000b2',
  gone: '00000000-0000-0000-0000-0000000000b3', // inactive member
}
let clientId: string
let templateId: string
let serviceId: string
let aliceTask: string
let bobTask: string

/** Run SQL as a signed-in user (authenticated role) or anon, inside a rolled-back transaction. */
async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query('begin')
  try {
    await db.query(user ? 'set local role authenticated' : 'set local role anon')
    if (user) await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user])
    return await fn()
  } finally {
    await db.query('rollback')
  }
}
const q = (sql: string, params: unknown[] = []) => db.query(sql, params)
/** Statement that must fail inside a savepoint so the surrounding transaction keeps working. */
async function denied(sql: string, params: unknown[] = []) {
  await db.query('savepoint s')
  try {
    await db.query(sql, params)
  } catch (e) {
    await db.query('rollback to savepoint s')
    return e as Error & { code?: string }
  }
  throw new Error(`Expected failure but succeeded: ${sql}`)
}

beforeAll(async () => {
  await db.connect()
  for (const [email, id] of [
    ['admin@example.test', ids.admin], ['alice@example.test', ids.alice],
    ['bob@example.test', ids.bob], ['gone@example.test', ids.gone],
  ]) {
    await q(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
  }
  await q(`update profiles set role = 'admin' where id = $1`, [ids.admin])
  await q(`update profiles set active = false where id = $1`, [ids.gone])
  clientId = (await q(`insert into clients (name, external_ref) values ('Test Client', 'tc-1') returning id`)).rows[0].id
  const svc = (await q(`select id from services where key = 'social'`)).rows[0].id
  serviceId = svc
  templateId = (await q(`select id from task_templates where service_id = $1 order by sort_order limit 1`, [svc])).rows[0].id
  const mk = async (assignee: string, title: string) =>
    (await q(
      `insert into tasks (client_id, service_id, template_id, month, title, assignee_id, source, target, status)
       values ($1,$2,$3,'2027-01-01',$4,$5,'auto',12,'todo') returning id`,
      [clientId, serviceId, templateId, title, assignee],
    )).rows[0].id
  aliceTask = await mk(ids.alice, 'Alice task')
  // second template to avoid the one-per-month unique index
  const t2 = (await q(`select id from task_templates where service_id = $1 order by sort_order offset 1 limit 1`, [svc])).rows[0].id
  bobTask = (await q(
    `insert into tasks (client_id, service_id, template_id, month, title, assignee_id, source, target)
     values ($1,$2,$3,'2027-01-01','Bob task',$4,'auto',4) returning id`, [clientId, serviceId, t2, ids.bob])).rows[0].id
  await q(`insert into metrics (client_id, month, source, key, value) values ($1,'2027-01-01','instagram','followers',100)`, [clientId])
  await q(`insert into reports (client_id, month) values ($1,'2027-01-01')`, [clientId])
  await q(`insert into integrations (client_id, provider, token_ciphertext) values ($1,'instagram','secret-cipher')`, [clientId])
  await q(`insert into inbound_events (source, external_id, payload) values ('papr','p1','{}')`)
})
afterAll(async () => { await db.end() })

describe('profiles', () => {
  it('creates a member profile for a new auth user, ignoring metadata role', async () => {
    await q(`insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000c9','x@example.test','{"role":"admin"}')`)
    const r = await q(`select role from profiles where id = '00000000-0000-0000-0000-0000000000c9'`)
    expect(r.rows[0].role).toBe('member')
  })
  it('lets a member read profiles but not change their own role', async () => {
    await as(ids.alice, async () => {
      expect((await q(`select id from profiles`)).rowCount).toBeGreaterThan(1)
      const r = await q(`update profiles set role = 'admin' where id = $1`, [ids.alice])
      expect(r.rowCount).toBe(0)
    })
  })
})

describe('task visibility', () => {
  it('member sees only own tasks', async () => {
    await as(ids.alice, async () => {
      const r = await q(`select id from tasks`)
      expect(r.rows.map((x) => x.id)).toEqual([aliceTask])
    })
  })
  it('admin sees all tasks', async () => {
    await as(ids.admin, async () => {
      expect((await q(`select id from tasks`)).rowCount).toBe(2)
    })
  })
  it('anon sees nothing', async () => {
    await as(null, async () => {
      const e = await denied(`select * from tasks`)
      expect(e.code).toBe('42501')
    })
  })
  it('inactive member sees no tasks', async () => {
    await as(ids.gone, async () => {
      expect((await q(`select id from tasks`)).rowCount).toBe(0)
      expect((await q(`select id from clients`)).rowCount).toBe(0)
    })
  })
})

describe('member cannot touch another member task', () => {
  it('update affects zero rows', async () => {
    await as(ids.alice, async () => {
      const r = await q(`update tasks set delivered = 99 where id = $1`, [bobTask])
      expect(r.rowCount).toBe(0)
    })
  })
  it('delete affects zero rows', async () => {
    await as(ids.alice, async () => {
      expect((await q(`delete from tasks where id = $1`, [bobTask])).rowCount).toBe(0)
      expect((await q(`delete from tasks where id = $1`, [aliceTask])).rowCount).toBe(0)
    })
  })
  it('cannot reassign own task to someone else (row leaves visibility)', async () => {
    await as(ids.alice, async () => {
      const e = await denied(`update tasks set assignee_id = $1 where id = $2`, [ids.bob, aliceTask])
      expect(e.code).toBe('42501')
    })
  })
  it('cannot insert a task for another assignee', async () => {
    await as(ids.alice, async () => {
      const e = await denied(
        `insert into tasks (client_id, month, title, assignee_id, source) values ($1,'2027-01-01','x',$2,'manual')`,
        [clientId, ids.bob])
      expect(e.code).toBe('42501')
    })
  })
  it('cannot read events or time of another member', async () => {
    await q(`insert into time_entries (task_id, user_id, date, minutes) values ($1,$2,'2027-01-05',30)`, [bobTask, ids.bob])
    await as(ids.alice, async () => {
      expect((await q(`select id from time_entries`)).rowCount).toBe(0)
      const ev = await q(`select task_id from task_events`)
      expect(ev.rows.every((r) => r.task_id === aliceTask)).toBe(true)
    })
  })
  it('cannot log time against another member task', async () => {
    await as(ids.alice, async () => {
      const e = await denied(
        `insert into time_entries (task_id, user_id, date, minutes) values ($1,$2,'2027-01-05',10)`, [bobTask, ids.alice])
      expect(e.code).toBe('42501')
    })
  })
})

describe('member own-task limits', () => {
  it('can add a manual task for self only', async () => {
    await as(ids.alice, async () => {
      await q(`insert into tasks (client_id, month, title, assignee_id, source) values ($1,'2027-01-01','Own manual',$2,'manual')`, [clientId, ids.alice])
    })
  })
  it('cannot insert a pre-approved or auto task', async () => {
    await as(ids.alice, async () => {
      const e = await denied(
        `insert into tasks (client_id, month, title, assignee_id, source, status, approved_at) values ($1,'2027-01-01','x',$2,'manual','done',now())`,
        [clientId, ids.alice])
      expect(e.code).toBe('42501')
    })
  })
  it('can move todo -> doing -> review and update delivered', async () => {
    await as(ids.alice, async () => {
      await q(`update tasks set status = 'doing', delivered = 3 where id = $1`, [aliceTask])
      await q(`update tasks set status = 'review', delivered = 12 where id = $1`, [aliceTask])
      const r = await q(`select status, delivered from tasks where id = $1`, [aliceTask])
      expect(r.rows[0]).toEqual({ status: 'review', delivered: 12 })
    })
  })
  it('cannot change target, due date, or approval fields', async () => {
    await as(ids.alice, async () => {
      for (const set of [`target = 1`, `due_date = '2027-01-01'`, `approved_by = '${ids.alice}'`, `review_note = 'x'`, `title = 'new'`]) {
        const e = await denied(`update tasks set ${set} where id = $1`, [aliceTask])
        expect(e.code, set).toBe('42501')
      }
    })
  })
  it('cannot mark done or skip review', async () => {
    await as(ids.alice, async () => {
      expect((await denied(`update tasks set status = 'done', approved_at = now() where id = $1`, [aliceTask])).code).toBe('42501')
      expect((await denied(`update tasks set status = 'review' where id = $1`, [aliceTask])).code).toBe('42501')
    })
  })
  it('cannot edit a task that is awaiting approval', async () => {
    await q(`update tasks set status = 'review' where id = $1`, [aliceTask])
    try {
      await as(ids.alice, async () => {
        const e = await denied(`update tasks set status = 'doing' where id = $1`, [aliceTask])
        expect(e.code).toBe('42501')
        const e2 = await denied(`update tasks set delivered = 1 where id = $1`, [aliceTask])
        expect(e2.code).toBe('42501')
      })
    } finally {
      await q(`update tasks set status = 'todo', delivered = 0 where id = $1`, [aliceTask])
    }
  })
})

describe('approvals', () => {
  async function toReview(id: string) {
    await q(`update tasks set status = 'review', delivered = 12 where id = $1`, [id])
  }
  it('member cannot approve or send back', async () => {
    await toReview(aliceTask)
    try {
      await as(ids.alice, async () => {
        expect((await denied(`select approve_task($1)`, [aliceTask])).code).toBe('42501')
        expect((await denied(`select send_back_task($1, 'x')`, [aliceTask])).code).toBe('42501')
      })
    } finally { await q(`update tasks set status = 'todo', delivered = 0 where id = $1`, [aliceTask]) }
  })
  it('member cannot call approve directly as anon', async () => {
    await as(null, async () => {
      expect((await denied(`select approve_task($1)`, [aliceTask])).code).toBe('42501')
    })
  })
  it('admin approves, task becomes done with audit event', async () => {
    await toReview(aliceTask)
    await as(ids.admin, async () => {
      await q(`select approve_task($1)`, [aliceTask])
      const t = (await q(`select status, approved_by, approved_at from tasks where id = $1`, [aliceTask])).rows[0]
      expect(t.status).toBe('done')
      expect(t.approved_by).toBe(ids.admin)
      expect(t.approved_at).not.toBeNull()
      const ev = await q(`select action, actor_id from task_events where task_id = $1 and action = 'approved'`, [aliceTask])
      expect(ev.rows).toEqual([{ action: 'approved', actor_id: ids.admin }])
    })
    await q(`update tasks set status = 'todo', approved_by = null, approved_at = null, delivered = 0 where id = $1`, [aliceTask])
  })
  it('send back needs a note and returns task to doing', async () => {
    await toReview(aliceTask)
    await as(ids.admin, async () => {
      expect((await denied(`select send_back_task($1, '  ')`, [aliceTask])).code).toBe('P0001')
      await q(`select send_back_task($1, 'Fix captions')`, [aliceTask])
      const t = (await q(`select status, review_note from tasks where id = $1`, [aliceTask])).rows[0]
      expect(t).toEqual({ status: 'doing', review_note: 'Fix captions' })
      const ev = await q(`select note from task_events where task_id = $1 and action = 'sent_back'`, [aliceTask])
      expect(ev.rows[0].note).toBe('Fix captions')
    })
    await q(`update tasks set status = 'todo', review_note = null, delivered = 0 where id = $1`, [aliceTask])
  })
  it('cannot approve a task that is not in review', async () => {
    await as(ids.admin, async () => {
      expect((await denied(`select approve_task($1)`, [bobTask])).code).toBe('P0001')
    })
  })
  it('done always requires approval fields (constraint)', async () => {
    await db.query('begin')
    const e = await denied(`update tasks set status = 'done' where id = $1`, [bobTask])
    await db.query('rollback')
    expect(e.code).toBe('23514')
  })
})

describe('audit trail', () => {
  it('members cannot write or alter task_events', async () => {
    await as(ids.alice, async () => {
      expect((await denied(`insert into task_events (task_id, action) values ($1,'forged')`, [aliceTask])).code).toBe('42501')
      expect((await denied(`delete from task_events`)).code).toBe('42501')
    })
    await as(ids.admin, async () => {
      expect((await denied(`update task_events set action = 'x'`)).code).toBe('42501')
    })
  })
})

describe('config and admin-only tables', () => {
  it('member reads clients and templates but cannot write them', async () => {
    await as(ids.alice, async () => {
      expect((await q(`select id from clients`)).rowCount).toBe(1)
      expect((await q(`select id from task_templates`)).rowCount).toBeGreaterThan(10)
      for (const sql of [
        `insert into clients (name) values ('x')`,
        `insert into services (key, name, recurring) values ('zz','Z',true)`,
        `insert into task_templates (service_id, title, monthly_target) values ('${serviceId}','x',1)`,
      ]) expect((await denied(sql)).code, sql).toBe('42501')
      const u = await q(`update task_templates set monthly_target = 999`)
      expect(u.rowCount).toBe(0)
      const d = await q(`delete from clients`)
      expect(d.rowCount).toBe(0)
    })
  })
  it('admin can write config', async () => {
    await as(ids.admin, async () => {
      await q(`insert into clients (name) values ('Another')`)
      await q(`update task_templates set monthly_target = 5 where id = $1`, [templateId])
    })
  })
  it('member cannot read metrics, reports, integrations or inbound events', async () => {
    await as(ids.alice, async () => {
      expect((await q(`select 1 from metrics`)).rowCount).toBe(0)
      expect((await q(`select 1 from reports`)).rowCount).toBe(0)
      expect((await q(`select id from integrations`)).rowCount).toBe(0)
      expect((await q(`select 1 from inbound_events`)).rowCount).toBe(0)
    })
  })
  it('member cannot write metrics or reports', async () => {
    await as(ids.alice, async () => {
      expect((await denied(`insert into metrics (client_id, month, source, key, value) values ($1,'2027-01-01','instagram','reach',1)`, [clientId])).code).toBe('42501')
      expect((await denied(`insert into reports (client_id, month) values ($1,'2027-02-01')`, [clientId])).code).toBe('42501')
      expect((await q(`update reports set notes = 'x'`)).rowCount).toBe(0)
    })
  })
  it('admin reads metrics and reports', async () => {
    await as(ids.admin, async () => {
      expect((await q(`select 1 from metrics`)).rowCount).toBe(1)
      expect((await q(`select 1 from reports`)).rowCount).toBe(1)
    })
  })
  it('integration tokens are unreadable even by admin through the browser role', async () => {
    await as(ids.admin, async () => {
      expect((await q(`select id, provider, status from integrations`)).rowCount).toBe(1)
      expect((await denied(`select token_ciphertext from integrations`)).code).toBe('42501')
      expect((await denied(`select * from integrations`)).code).toBe('42501')
      expect((await denied(`insert into integrations (client_id, provider) values ($1,'meta_ads')`, [clientId])).code).toBe('42501')
    })
  })
  it('admins read inbound events but cannot write them', async () => {
    await as(ids.admin, async () => {
      expect((await q(`select 1 from inbound_events`)).rowCount).toBe(1)
      expect((await denied(`insert into inbound_events (source, external_id, payload) values ('papr','p2','{}')`)).code).toBe('42501')
    })
  })
})

describe('data integrity', () => {
  it('one template creates at most one task per client per month', async () => {
    await db.query('begin')
    const e = await denied(
      `insert into tasks (client_id, service_id, template_id, month, title, source) values ($1,$2,$3,'2027-01-01','dup','auto')`,
      [clientId, serviceId, templateId])
    await db.query('rollback')
    expect(e.code).toBe('23505')
  })
  it('allows the same template in a different month', async () => {
    await db.query('begin')
    await q(`insert into tasks (client_id, service_id, template_id, month, title, source) values ($1,$2,$3,'2027-02-01','feb','auto')`, [clientId, serviceId, templateId])
    await db.query('rollback')
  })
  it('allows only one running timer per user', async () => {
    await db.query('begin')
    await q(`insert into time_entries (task_id, user_id, date, started_at) values ($1,$2,'2027-01-05',now())`, [aliceTask, ids.alice])
    const e = await denied(`insert into time_entries (task_id, user_id, date, started_at) values ($1,$2,'2027-01-05',now())`, [aliceTask, ids.alice])
    expect(e.code).toBe('23505')
    await db.query('rollback')
  })
  it('seeds 14 services and their templates', async () => {
    expect((await q(`select count(*)::int n from services`)).rows[0].n).toBe(14)
    expect((await q(`select count(*)::int n from task_templates`)).rows[0].n).toBe(41)
    expect((await q(`select count(*)::int n from services where recurring`)).rows[0].n).toBe(5)
  })
  it('has RLS enabled on every public table', async () => {
    const r = await q(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)
    expect(r.rows).toEqual([])
  })
})

describe('task generation', () => {
  let gc: string
  beforeAll(async () => {
    gc = (await q(`insert into clients (name) values ('Gen Client') returning id`)).rows[0].id
    const seo = (await q(`select id from services where key = 'seo'`)).rows[0].id
    const web = (await q(`select id from services where key = 'website'`)).rows[0].id
    await q(`insert into client_services (client_id, service_id, start_month) values ($1,$2,'2027-03-01'),($1,$3,'2027-03-01')`, [gc, seo, web])
  })
  const count = async (month: string) =>
    (await q(`select count(*)::int n from tasks where client_id = $1 and month = $2`, [gc, month])).rows[0].n
  const gen = async (month: string) => (await q(`select generate_tasks($1, $2) n`, [gc, month])).rows[0].n

  it('creates recurring and one-off tasks in the start month', async () => {
    expect(await gen('2027-03-01')).toBe(5 + 4)
    expect(await count('2027-03-01')).toBe(9)
  })
  it('generating twice creates no duplicates', async () => {
    expect(await gen('2027-03-01')).toBe(0)
    expect(await gen('2027-03-15')).toBe(0) // any day in the month maps to the same month
    expect(await count('2027-03-01')).toBe(9)
  })
  it('creates only recurring tasks in later months, and none before start', async () => {
    expect(await gen('2027-04-01')).toBe(5)
    expect(await gen('2027-04-01')).toBe(0)
    expect(await gen('2027-02-01')).toBe(0)
  })
  it('respects end_month', async () => {
    await q(`update client_services set end_month = '2027-04-01' where client_id = $1`, [gc])
    expect(await gen('2027-05-01')).toBe(0)
  })
  it('uses client overrides for the target and clamps due dates to month end', async () => {
    const tpl = (await q(`select id from task_templates where title = 'Blog articles'`)).rows[0].id
    await q(`insert into client_template_overrides (client_id, template_id, target) values ($1,$2,9)`, [gc, tpl])
    await q(`update task_templates set default_offset_day = 30 where id = $1`, [tpl])
    await q(`update client_services set end_month = null where client_id = $1`, [gc])
    await gen('2027-02-01') // before start: nothing
    await q(`update client_services set start_month = '2027-02-01' where client_id = $1`, [gc])
    await q(`delete from tasks where client_id = $1 and month = '2027-02-01'`, [gc])
    await gen('2027-02-01')
    const r = (await q(`select target, due_date::text from tasks where client_id = $1 and month = '2027-02-01' and title = 'Blog articles'`, [gc])).rows[0]
    expect(r).toEqual({ target: 9, due_date: '2027-02-28' })
    await q(`update task_templates set default_offset_day = 27 where id = $1`, [tpl])
  })
  it('skips inactive clients when generating for all', async () => {
    await q(`update clients set active = false where id = $1`, [gc])
    await q(`delete from tasks where client_id = $1 and month = '2027-06-01'`, [gc])
    expect((await q(`select generate_tasks(null, '2027-06-01') n`)).rows[0].n).toBe(0)
    await q(`update clients set active = true where id = $1`, [gc])
  })
  it('is admin only for signed-in users', async () => {
    await as(ids.alice, async () => {
      expect((await denied(`select generate_tasks($1, '2027-07-01')`, [gc])).code).toBe('42501')
    })
    await as(ids.admin, async () => {
      await q(`select generate_tasks($1, '2027-07-01')`, [gc])
    })
  })
})

describe('timers', () => {
  it('starts, rejects a second timer, and stops with minutes', async () => {
    await as(ids.alice, async () => {
      await q(`select start_timer($1)`, [aliceTask])
      expect((await denied(`select start_timer($1)`, [aliceTask])).code).toBe('23505')
      await q(`update time_entries set started_at = now() - interval '45 minutes' where user_id = $1 and ended_at is null`, [ids.alice])
      const m = (await q(`select stop_timer() m`)).rows[0].m
      expect(m).toBe(45)
      expect((await denied(`select stop_timer()`)).code).toBe('P0001')
    })
  })
  it('cannot start a timer on another member task', async () => {
    await as(ids.alice, async () => {
      expect((await denied(`select start_timer($1)`, [bobTask])).code).toBe('42501')
    })
  })
})

describe('reports and metrics', () => {
  it('an approved report must carry a snapshot, hash and approval time', async () => {
    await db.query('begin')
    const e = await denied(`insert into reports (client_id, month, status) values ($1,'2027-08-01','approved')`, [clientId])
    await db.query('rollback')
    expect(e.code).toBe('23514')
  })
  it('admin can approve with a snapshot; one report per client and month', async () => {
    await as(ids.admin, async () => {
      await q(`update reports set status='approved', snapshot='{"version":1}', snapshot_hash='abc', approved_by=$1, approved_at=now() where client_id=$2 and month='2027-01-01'`, [ids.admin, clientId])
      expect((await denied(`insert into reports (client_id, month) values ($1,'2027-01-01')`, [clientId])).code).toBe('23505')
    })
  })
  it('metrics are unique per client, month, source and key; blank source none is rejected', async () => {
    await as(ids.admin, async () => {
      expect((await denied(`insert into metrics (client_id, month, source, key, value) values ($1,'2027-01-01','instagram','followers',5)`, [clientId])).code).toBe('23505')
      expect((await denied(`insert into metrics (client_id, month, source, key, value) values ($1,'2027-01-01','none','x',5)`, [clientId])).code).toBe('23514')
      await q(`insert into metrics (client_id, month, source, key, value) values ($1,'2027-01-01','instagram','followers',7) on conflict (client_id, month, source, key) do update set value = excluded.value`, [clientId])
      expect(Number((await q(`select value from metrics where client_id=$1 and source='instagram' and key='followers'`, [clientId])).rows[0].value)).toBe(7)
    })
  })
})

describe('PAPR handoff', () => {
  const payload = (over: Record<string, unknown> = {}) => ({
    event: 'proposal.accepted', proposal_id: 'prop-1', accepted_at: '2027-03-02T10:00:00Z',
    client: { external_ref: 'ext-100', name: 'Fictional Cafe' },
    services: [{ key: 'seo', start_month: '2027-03', targets: {} }],
    ...over,
  })
  const run = async (p: ReturnType<typeof payload>) =>
    (await q(`select process_papr_event($1, $2::jsonb) r`, [p.proposal_id, JSON.stringify(p)])).rows[0].r
  const counts = async () => (await q(`select
    (select count(*)::int from clients) clients, (select count(*)::int from client_services) links,
    (select count(*)::int from tasks) tasks, (select count(*)::int from inbound_events) events`)).rows[0]

  it('creates the client, attaches services and generates tasks', async () => {
    await q(`update client_services set start_month = start_month where false`)
    const r = await run(payload({ services: [{ key: 'seo', start_month: '2020-01' }] }))
    expect(r).toMatchObject({ status: 'processed', client_created: true, services_added: ['seo'], unknown_services: [] })
    expect(r.tasks_created).toBeGreaterThan(0)
    const c = (await q(`select name, active from clients where external_ref = 'ext-100'`)).rows
    expect(c).toEqual([{ name: 'Fictional Cafe', active: true }])
  })
  it('a repeated event changes nothing', async () => {
    const before = await counts()
    const snapshot = JSON.stringify((await q(`select * from tasks order by id`)).rows)
    const again = await run(payload({ services: [{ key: 'seo', start_month: '2020-01' }] }))
    expect(again).toEqual({ status: 'duplicate' })
    expect(await counts()).toEqual(before)
    expect(JSON.stringify((await q(`select * from tasks order by id`)).rows)).toBe(snapshot)
  })
  it('even a changed payload with the same proposal id is ignored', async () => {
    const before = await counts()
    const r = await run(payload({ client: { external_ref: 'ext-999', name: 'Other' }, services: [{ key: 'social', start_month: '2027-03' }] }))
    expect(r.status).toBe('duplicate')
    expect(await counts()).toEqual(before)
  })
  it('matches clients by external_ref, not by name', async () => {
    const same = await run(payload({ proposal_id: 'prop-2', client: { external_ref: 'ext-100', name: 'Renamed Cafe' }, services: [{ key: 'seo', start_month: '2020-01' }] }))
    expect(same).toMatchObject({ status: 'processed', client_created: false, services_added: [] })
    expect((await q(`select name from clients where external_ref = 'ext-100'`)).rows[0].name).toBe('Fictional Cafe')
    const other = await run(payload({ proposal_id: 'prop-3', client: { external_ref: 'ext-101', name: 'Fictional Cafe' }, services: [] }))
    expect(other.client_created).toBe(true)
    expect((await q(`select count(*)::int n from clients where name = 'Fictional Cafe'`)).rows[0].n).toBe(2)
  })
  it('stores unknown service keys and flags them for the admin', async () => {
    const r = await run(payload({ proposal_id: 'prop-4', client: { external_ref: 'ext-102', name: 'Mixed Co' }, services: [{ key: 'seo', start_month: '2027-03' }, { key: 'hologram', start_month: '2027-03' }] }))
    expect(r).toMatchObject({ services_added: ['seo'], unknown_services: ['hologram'] })
    const ev = (await q(`select error, processed_at, payload from inbound_events where external_id = 'prop-4'`)).rows[0]
    expect(ev.error).toContain('hologram')
    expect(ev.processed_at).not.toBeNull()
    expect(JSON.stringify(ev.payload)).toContain('hologram')
  })
  it('records received targets as not applied instead of dropping them', async () => {
    const r = await run(payload({ proposal_id: 'prop-5', client: { external_ref: 'ext-103', name: 'Targets Co' }, services: [{ key: 'seo', start_month: '2027-03', targets: { 'Blog articles': 8 } }] }))
    expect(r.warnings[0]).toContain('not applied')
    expect((await q(`select count(*)::int n from client_template_overrides o join clients c on c.id = o.client_id where c.external_ref = 'ext-103'`)).rows[0].n).toBe(0)
  })
  it('creates no tasks before a future start month', async () => {
    const r = await run(payload({ proposal_id: 'prop-6', client: { external_ref: 'ext-104', name: 'Future Co' }, services: [{ key: 'seo', start_month: '2099-01' }] }))
    expect(r.tasks_created).toBe(0)
  })
  it('reprocessing after the service exists attaches it, and a second reprocess changes nothing', async () => {
    await q(`insert into services (key, name, recurring) values ('hologram', 'Hologram', true)`)
    const ev = (await q(`select id from inbound_events where external_id = 'prop-4'`)).rows[0].id
    await as(ids.admin, async () => {
      const r1 = (await q(`select reprocess_papr_event($1) r`, [ev])).rows[0].r
      expect(r1.services_added).toEqual(['hologram'])
      const r2 = (await q(`select reprocess_papr_event($1) r`, [ev])).rows[0].r
      expect(r2).toMatchObject({ services_added: [], tasks_created: 0 })
      expect((await q(`select error from inbound_events where id = $1`, [ev])).rows[0].error).toBeNull()
    })
  })
  it('only the service role can process events; only admins can reprocess', async () => {
    await as(ids.admin, async () => {
      expect((await denied(`select process_papr_event('x', '{}'::jsonb)`)).code).toBe('42501')
    })
    const ev = (await q(`select id from inbound_events limit 1`)).rows[0].id
    await as(ids.alice, async () => {
      expect((await denied(`select reprocess_papr_event($1)`, [ev])).code).toBe('42501')
    })
  })
  it('rejects a payload without a client reference and leaves no trace', async () => {
    const before = await counts()
    await db.query('begin')
    const e = await denied(`select process_papr_event('bad-1', '{"client":{"name":"No Ref"},"services":[]}'::jsonb)`)
    await db.query('rollback')
    expect(e.code).toBe('P0001')
    expect(await counts()).toEqual(before)
  })
})

describe('synced metrics', () => {
  let sc: string
  const sync = async (rows: { key: string; value: number }[]) =>
    (await q(`select upsert_synced_metrics($1, '2027-05-01', 'search_console', $2::jsonb) r`, [sc, JSON.stringify(rows)])).rows[0].r
  const val = async (key: string) =>
    (await q(`select value::float, origin, fetched_at from metrics where client_id=$1 and month='2027-05-01' and source='search_console' and key=$2`, [sc, key])).rows[0]
  beforeAll(async () => { sc = (await q(`insert into clients (name) values ('Sync Client') returning id`)).rows[0].id })

  it('inserts synced values as api origin with a fetch time', async () => {
    const r = await sync([{ key: 'clicks', value: 100 }, { key: 'impressions', value: 2000 }])
    expect(r).toEqual({ written: 2, kept_manual: [] })
    expect(await val('clicks')).toMatchObject({ value: 100, origin: 'api' })
    expect((await val('clicks')).fetched_at).not.toBeNull()
  })
  it('updates earlier synced values', async () => {
    await sync([{ key: 'clicks', value: 120 }])
    expect((await val('clicks')).value).toBe(120)
  })
  it('never overwrites a manual value and reports the difference', async () => {
    await q(`insert into metrics (client_id, month, source, key, value, origin) values ($1,'2027-05-01','search_console','ctr',4.5,'manual')`, [sc])
    const r = await sync([{ key: 'ctr', value: 3.1 }, { key: 'clicks', value: 130 }])
    expect(r).toEqual({ written: 1, kept_manual: [{ key: 'ctr', manual: 4.5, synced: 3.1 }] })
    expect(await val('ctr')).toMatchObject({ value: 4.5, origin: 'manual' })
    expect((await val('clicks')).value).toBe(130)
  })
  it('is callable only by the service role', async () => {
    await as(ids.admin, async () => {
      expect((await denied(`select upsert_synced_metrics($1, '2027-05-01', 'search_console', '[]'::jsonb)`, [sc])).code).toBe('42501')
    })
  })
})

describe('review fixes: database', () => {
  it('deleting a template keeps its generated tasks', async () => {
    const c = (await q(`insert into clients (name) values ('Delete Tpl Client') returning id`)).rows[0].id
    const svc = (await q(`select id from services where key = 'd2c'`)).rows[0].id
    await q(`insert into client_services (client_id, service_id, start_month) values ($1,$2,'2027-03-01')`, [c, svc])
    await q(`select generate_tasks($1, '2027-03-01')`, [c])
    const tpl = (await q(`select id from task_templates where service_id = $1 and title = 'Retention messages'`, [svc])).rows[0].id
    await as(ids.admin, async () => {
      await q(`delete from task_templates where id = $1`, [tpl])
      const t = (await q(`select source, template_id from tasks where client_id = $1 and title = 'Retention messages'`, [c])).rows
      expect(t).toEqual([{ source: 'auto', template_id: null }])
    })
  })

  describe('one-off services', () => {
    let c: string
    beforeAll(async () => {
      c = (await q(`insert into clients (name) values ('One Off Client') returning id`)).rows[0].id
      const svc = (await q(`select id from services where key = 'crm'`)).rows[0].id
      await q(`insert into client_services (client_id, service_id, start_month) values ($1,$2,'2027-03-01')`, [c, svc])
    })
    const gen = async (m: string) => (await q(`select generate_tasks($1, $2) n`, [c, m])).rows[0].n
    it('are not created before their start month', async () => { expect(await gen('2027-02-01')).toBe(0) })
    it('are created the first time generation runs after a missed start month, in that month', async () => {
      expect(await gen('2027-05-01')).toBe(2)
      expect((await q(`select distinct month::text m from tasks where client_id = $1`, [c])).rows).toEqual([{ m: '2027-05-01' }])
    })
    it('are never created a second time, in any month', async () => {
      expect(await gen('2027-05-01')).toBe(0)
      expect(await gen('2027-06-01')).toBe(0)
      expect(await gen('2027-03-01')).toBe(0)
      expect((await q(`select count(*)::int n from tasks where client_id = $1`, [c])).rows[0].n).toBe(2)
    })
  })

  describe('PAPR renewals', () => {
    const ev = (id: string, start: string) => JSON.stringify({
      event: 'proposal.accepted', proposal_id: id, accepted_at: '2027-03-02T10:00:00Z',
      client: { external_ref: 'renew-1', name: 'Renew Co' }, services: [{ key: 'seo', start_month: start }],
    })
    const run = async (id: string, start: string) => (await q(`select process_papr_event($1, $2::jsonb) r`, [id, ev(id, start)])).rows[0].r
    it('same start month again is quiet', async () => {
      await run('rn-1', '2099-03')
      const r = await run('rn-2', '2099-03')
      expect(r).toMatchObject({ services_added: [], warnings: [] })
    })
    it('a different start month is reported, not applied, and flagged for the admin', async () => {
      const r = await run('rn-3', '2099-07')
      expect(r.services_added).toEqual([])
      expect(r.warnings[0]).toMatch(/already attached \(from 2099-03\).*2099-07 was not applied/)
      expect((await q(`select to_char(start_month,'YYYY-MM') s from client_services cs join clients c on c.id = cs.client_id where c.external_ref = 'renew-1'`)).rows[0].s).toBe('2099-03')
      expect((await q(`select error from inbound_events where external_id = 'rn-3'`)).rows[0].error).toContain('already attached')
    })
    it('an ended service is reported', async () => {
      await q(`update client_services set end_month = '2099-05-01' where client_id = (select id from clients where external_ref = 'renew-1')`)
      const r = await run('rn-4', '2099-03')
      expect(r.warnings[0]).toContain('ended 2099-05')
    })
  })
})
