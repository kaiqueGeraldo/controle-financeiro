import assert from 'node:assert/strict';
import test from 'node:test';
import {api, checkApi, probeApi} from './release-api.mjs';

const row = (suffix, status = 'SUCCESS') => ({
  id: '00000000-0000-0000-0000-00000000000' + suffix,
  status,
  meta: {
    rootDirectory: '/controle-financeiro-backend',
    imageDigest: 'sha256:' + suffix.repeat(64),
    cliMessage: suffix.repeat(40),
    serviceManifest: {deploy: {numReplicas: 1, multiRegionConfig: {x: {numReplicas: 1}}}}
  }
});
const old = row('1'), fresh = row('2');
const fixture = (...steps) => ({
  probes: 0,
  list: () => steps.length > 1 ? steps.shift() : steps[0],
  upload: () => fresh.id,
  probe() { this.probes++; },
  wait() {}
});

test('Only probe the candidate once the old replica is drained, then recheck identity', async () => {
  const io = fixture([old], [old], [old, row('2','DEPLOYING')], [fresh,old], [fresh]);
  let calls = 0;
  const result = await api(() => { calls++; }, io);
  assert.equal(calls, 2);
  assert.equal(io.probes, 2);
  assert.equal(result.id, fresh.id);
  assert.equal(result.previousId, old.id);
  assert.equal(result.sha, fresh.meta.cliMessage);
});

test('Refuse ambiguous replicas, target mismatch, missing digest and unstable origin', async () => {
  const multi = row('3');
  multi.meta.serviceManifest.deploy.numReplicas = 2;
  const missing = row('4');
  delete missing.meta.imageDigest;
  for (const invalid of [[], [old, fresh], [multi], [missing], [{...old, serviceId:'elsewhere'}]]) {
    await assert.rejects(checkApi(fixture(invalid)));
  }
  await assert.rejects(checkApi(fixture([old], [fresh])), /changed/);
  const unknown = row('5');
  unknown.meta.cliMessage = 'release-' + old.meta.cliMessage;
  assert.equal((await checkApi(fixture([unknown]))).sha, null);
});

test('No success from failed, concurrent, stale or missing deployments', async () => {
  for (const next of [[row('2','FAILED')], [fresh,row('4')], [old], [fresh,old]]) {
    await assert.rejects(api(() => {}, fixture([old], [old], next)));
  }
  await assert.rejects(api(() => {}, {...fixture([old]), upload: () => old.id}), /new deployment/);
  await assert.rejects(api(() => {}, fixture([old],[old],[fresh],[old])), /changed/);
  let uploaded = false;
  await assert.rejects(api(() => { throw Error('obsolete'); }, {...fixture([old]), upload: () => { uploaded = true; }}));
  assert.equal(uploaded, false);
});

test('Require both protected probes UP, reject anonymous success, redirects and raw provider errors', async () => {
  const key = 'a'.repeat(64);
  const seen = [];
  await probeApi(key, (url, options) => {
    assert.equal(options.redirect,'error');
    const approved = options.headers?.['x-cf-bff-access'] === key;
    seen.push([new URL(url).pathname,approved]);
    return approved ? Response.json({status:'UP'}) : new Response('', {status:403});
  });
  assert.deepEqual(seen, ['liveness','readiness'].flatMap(name =>
    [false,true].map(auth => ['/ops/health/' + name,auth])));
  for (const invalid of [() => Response.json({status:'UP'}), () => new Response('', {status:302}),
    (_, o) => o.headers ? Response.json({status:'DOWN'}) : new Response('', {status:403}),
    () => {throw new Error('sensitive');}]) {
    await assert.rejects(probeApi(key, invalid), e => e.message.includes('check failed') && !e.message.includes('sensitive'));
  }
});
