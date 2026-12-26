import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';

const stagingTimeout=720000;
const project = 'prj_OdfwpJWp3wv8ZgfpcjVEBscrj03r';
const team = 'team_XIdQ9KaGg5iPeIkN15K0Wscg';
const alias = 'controle-financeiro-kaiquedev.vercel.app';
const redirect = 'controle-financeiro-three-black.vercel.app';
const origin = 'https://controle-financeiro-production-aa40.up.railway.app';
const validId = id => /^dpl_[A-Za-z0-9]+$/.test(id);
const validHost = host => /^controle-financeiro-[a-z0-9-]+\.vercel\.app$/.test(host);

async function vercel(path, body) {
  assert(process.env.VERCEL_TOKEN, 'Vercel authentication missing');
  const response = await fetch('https://api.vercel.com/'+path+'?teamId='+team, {
    headers: {Authorization: 'Bearer '+process.env.VERCEL_TOKEN, 'Content-Type':'application/json'},
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    redirect:'error', signal:AbortSignal.timeout(20000)
  });
  assert(response.ok, 'Vercel API failed ('+response.status+')');
  return response.json();
}

async function probe(host) {
  assert(validHost(host));
  for(const route of ['/auth','/api/auth/user']) {
    const response = await fetch('https://'+host+route, {redirect:'manual',signal:AbortSignal.timeout(12000)});
    await response.body?.cancel();
    const location = new URL(response.headers.get('location') || '/', 'https://'+host);
    assert([302,307].includes(response.status) && location.origin==='https://vercel.com'
      && location.pathname.startsWith('/sso-api'), 'SSO missing');
  }
}

async function destination(api) {
  const active = await api('v4/aliases/'+alias);
  assert(active.projectId===project && active.alias===alias && !active.redirect && validId(active.deploymentId),
    'Protected alias has unexpected configuration');
  return active.deploymentId;
}

export async function checkWeb({api=vercel,check=probe}={}) {
  const p = await api('v9/projects/'+project);
  assert(p.id===project && p.accountId===team && p.rootDirectory==='controle-financeiro-frontend');
  assert(p.ssoProtection?.deploymentType==='all_except_custom_domains');
  assert(Object.keys(p.protectionBypass??{}).length===0 && Object.keys(p.trustedSources??{}).length===0);
  const production = p.targets?.production?.id;
  assert(validId(production), 'Invalid default production target');
  const legacy = await api('v4/aliases/'+redirect);
  assert(legacy.projectId===project && legacy.alias===redirect && legacy.redirect===alias, 'Redirect changed');
  const {envs} = await api('v9/projects/'+project+'/env');
  for(const key of ['BFF_UPSTREAM_ACCESS_KEY','BACKEND_API_URL']) {
    const rows = envs.filter(e=>e.key===key);
    assert(rows.length===1 && rows[0].target?.length===1 && rows[0].target[0]==='production'
      && !rows[0].gitBranch && !rows[0].customEnvironmentIds?.length, 'Production-only setting required: '+key);
    if(key==='BFF_UPSTREAM_ACCESS_KEY') assert(rows[0].type==='sensitive', 'Sensitive BFF setting required');
  }
  const active = await destination(api);
  await check(alias);
  const d = await api('v13/deployments/'+active);
  assert(d.id===active && d.projectId===project && d.target==='production' && d.readyState==='READY');
  const sha = d.meta?.gitCommitSha ?? null;
  assert(sha===null || /^[a-f0-9]{40}$/.test(sha), 'Invalid active SHA');
  return {production,active,sha};
}

export function deploymentArgs(sha) {
  assert.match(sha,/^[a-f0-9]{40}$/);
  return ['deploy','--yes','--no-wait','--archive','tgz','--json',
    '--prod','--skip-domain','--env','BACKEND_API_URL='+origin,'--meta','gitCommitSha='+sha];
}

function cliFailure(error) {
  // CLI messages and process errors can contain credentials or build output.
  if(error.code==='ETIMEDOUT') return 'upload timeout';
  if(error.code==='ENOENT' || error.code==='EACCES') return 'CLI unavailable';
  if(error.code==='ENOBUFS') return 'CLI output limit';
  let reason;
  try { reason=JSON.parse(error.stdout).reason; } catch { /* no structured error */ }
  if(['invalid_arguments','project_not_found','missing_scope','invalid_token','not_authorized',
    'upload_failed','missing_archive','size_limit_exceeded','deploy_failed','build_failed'].includes(reason)) return reason;
  if(/invalid token|not authorized|forbidden|no existing credentials/i.test(error.stderr)) return 'authentication';
  if(/project not found|could not find.*project|specified account/i.test(error.stderr)) return 'project access';
  return error.status===2 ? 'CLI arguments' : 'CLI execution';
}

export function stage(sha, run=execFileSync, {RUNNER_TEMP,VERCEL_TOKEN,HOME,PATH}=process.env) {
  const args=deploymentArgs(sha);
  let raw;
  try {
    raw=run(join(RUNNER_TEMP,'clients/node_modules/.bin/vercel'),args,{
      cwd:join(RUNNER_TEMP,'site'),stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:stagingTimeout,
      env:{HOME,PATH,VERCEL_TOKEN,VERCEL_ORG_ID:team,VERCEL_PROJECT_ID:project,VERCEL_TELEMETRY_DISABLED:'1',CI:'true'}
    });
  } catch(error) { throw Error('Protected frontend staging failed: '+cliFailure(error)); }
  let output;
  try { output=JSON.parse(raw); } catch { throw Error('Protected frontend staging failed: invalid CLI JSON'); }
  const deployment=output?.deployment ?? output;
  const id=deployment?.id ?? deployment?.deploymentId;
  assert(validId(id) && output.status!=='error' && !output.error,'Invalid CLI deployment response');
  return id;
}

async function waitUntilReady(api,id,pause,deadline) {
  while(Date.now()<deadline) {
    const d=await api('v13/deployments/'+id);
    assert(d.id===id && d.projectId===project && d.target==='production','Unexpected staged deployment');
    if(d.readyState==='READY') return d;
    assert(['QUEUED','INITIALIZING','BUILDING','PENDING'].includes(d.readyState),'Protected frontend build failed or canceled');
    await pause(5000);
  }
  throw Error('Protected frontend build timed out');
}

export async function web(current, {api=vercel,check=probe,deploy=stage,pause=sleep,sha=process.env.GITHUB_SHA}={}) {
  const before = await checkWeb({api,check});
  await current();
  const deadline = Date.now()+stagingTimeout;
  const id = await deploy(sha);
  assert(validId(id) && id!==before.active && id!==before.production, 'Invalid staged deployment');
  const d = await waitUntilReady(api,id,pause,deadline);
  assert(d.meta?.gitCommitSha===sha && validHost(d.url)
    && !d.alias?.length, 'Unexpected staged deployment');
  await check(d.url);
  assert.deepEqual(await checkWeb({api,check}),before,'Concurrent release detected');
  const assign = target => api('v2/deployments/'+target+'/aliases',{alias});
  await current();
  try {
    await assign(id);
    await confirm(id);
    await current();
  } catch {
    // An HTTP timeout can occur after assignment. Only undo a change that is still ours.
    const active = await destination(api);
    if(active===id) await assign(before.active);
    else assert(active===before.active,'Alias changed externally; manual reconciliation required');
    await confirm(before.active);
    throw Error('Promotion failed; previous protected alias verified');
  }

  async function confirm(expected) {
    for(let i=0;i<5;i++){
      if(await destination(api)===expected) break;
      await sleep(1500);
    }
    const after = await checkWeb({api,check});
    assert.deepEqual(after,{...before,active:expected,sha:expected===id ? sha : before.sha},'Production state mismatch');
  }
}
