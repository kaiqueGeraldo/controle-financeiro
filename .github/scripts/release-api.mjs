import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const project = '19974952-914d-4072-9140-e62e5ed23c31';
const environment = '73f7324a-a15f-4940-b2dc-d5bcb5510441';
const service = 'f4ad9689-58ed-4112-8bb2-2cfe4af24483';
const origin = 'https://controle-financeiro-production-aa40.up.railway.app';
const target = ['-p', project, '-e', environment, '-s', service];
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const inactive = new Set(['REMOVED', 'FAILED', 'CRASHED', 'SKIPPED', 'CANCELED', 'CANCELLED']);

function railway(args, cwd) {
  const {RUNNER_TEMP, RAILWAY_TOKEN, PATH, HOME} = process.env;
  assert(RAILWAY_TOKEN?.trim(), 'Railway project token required');
  try {
    const cli = join(RUNNER_TEMP, 'clients/node_modules/.bin/railway');
    return JSON.parse(execFileSync(cli, args, {
      cwd, env: {RAILWAY_TOKEN, PATH, HOME, CI: 'true'}, encoding: 'utf8',
      timeout: args[0] === 'up' ? 300000 : 30000, stdio: ['ignore', 'pipe', 'pipe']
    }));
  } catch {
    // Neither raw errors nor deployment metadata belong in the Actions log.
    throw new Error('Railway ' + args[0] + ' failed or returned invalid JSON');
  }
}

export async function probeApi(key, request = fetch) {
  assert(/^[a-f0-9]{64}$/.test(key ?? ''), 'BFF access key required');
  for (const route of ['liveness', 'readiness']) {
    const url = origin + '/ops/health/' + route;
    const options = () => ({redirect: 'error', signal: AbortSignal.timeout(10000), cache: 'no-store'});
    try {
      const denied = await request(url, options());
      await denied.body?.cancel();
      if (denied.status !== 403) throw new Error();
      const response = await request(url, {...options(), headers: {'x-cf-bff-access': key}});
      if (response.status !== 200 || (await response.json()).status !== 'UP') throw new Error();
    } catch {
      throw new Error('Production API protection or ' + route + ' check failed');
    }
  }
}

function production() {
  const {RUNNER_TEMP, GITHUB_SHA, BFF_UPSTREAM_ACCESS_KEY} = process.env;
  return {
    list: () => railway(['deployment', 'list', ...target, '--limit', '15', '--json'], RUNNER_TEMP),
    upload: () => railway(['up', '--detach', '--json', '--message', GITHUB_SHA, ...target],
      join(RUNNER_TEMP, 'bundle')).deploymentId,
    probe: () => probeApi(BFF_UPSTREAM_ACCESS_KEY),
    wait: () => sleep(5000)
  };
}

function active(rows) {
  assert(Array.isArray(rows), 'Railway deployment list unavailable');
  return rows.filter(row => !inactive.has(row.status));
}

function inspect(rows) {
  const live = active(rows);
  assert(live.length === 1 && live[0].status === 'SUCCESS', 'Expected only one successful API deployment');
  const {id, serviceId, environmentId, projectId, meta} = live[0];
  assert(uuid.test(id) && /^sha256:[a-f0-9]{64}$/.test(meta?.imageDigest), 'Missing Railway image identity');
  // The scoped CLI may omit top-level routing fields. Reject any contradictory values.
  assert((serviceId === undefined || serviceId === service) &&
    (environmentId === undefined || environmentId === environment) &&
    (projectId === undefined || projectId === project) &&
    meta.rootDirectory === '/controle-financeiro-backend', 'Unexpected Railway target');
  const deploy = meta.serviceManifest?.deploy;
  const regions = Object.values(deploy?.multiRegionConfig ?? {});
  assert(deploy?.numReplicas === 1 && regions.length === 1 && regions[0].numReplicas === 1,
    'Expected exactly one API replica');
  const initial = id === '3608d752-387d-4c57-97da-c12b8fdc5b9e' &&
    meta.imageDigest === 'sha256:b03251ec1d5b26681bf0a860e0b46e68631b3255c992c7ffaabbae138ac5f0b5';
  const sha = initial ? 'c1d6d498a295e8762ec6b2434b9b6119da7e210a' :
    [meta.cliMessage].find(value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)) ?? null;
  return {id, imageDigest: meta.imageDigest, sha};
}

export async function checkApi(io = production()) {
  const result = inspect(io.list());
  await io.probe();
  assert.deepEqual(inspect(io.list()), result, 'API changed during health checks');
  return result;
}

export async function api(current, io = production()) {
  const previous = await checkApi(io);
  await current();
  const id = io.upload();
  assert(uuid.test(id) && id !== previous.id, 'Expected a new deployment ID');
  console.log('Railway API previous=' + previous.id + ' candidate=' + id);
  for (let i = 0; i < 90; i++) {
    await io.wait();
    const rows = io.list();
    const candidate = rows.find(row => row.id === id);
    assert(!inactive.has(candidate?.status), 'Railway candidate failed');
    const live = active(rows);
    assert(live.every(row => row.id === id || row.id === previous.id), 'Concurrent Railway deployment');
    // During draining, probes could still be served by the old image.
    if (candidate?.status !== 'SUCCESS' || live.length !== 1) continue;
    const result = inspect(rows);
    await io.probe();
    assert.deepEqual(inspect(io.list()), result, 'API changed during health checks');
    await current();
    console.log('Railway API verified ' + id + ' ' + result.imageDigest);
    return {...result, previousId: previous.id};
  }
  throw new Error('Railway deployment not confirmed before timeout');
}
