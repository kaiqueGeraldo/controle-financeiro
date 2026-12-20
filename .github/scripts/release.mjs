import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const env = process.env;
const sha = env.GITHUB_SHA;
const front = 'controle-financeiro-frontend';
const back = 'controle-financeiro-backend';
const project = 'prj_OdfwpJWp3wv8ZgfpcjVEBscrj03r';
const team = 'team_XIdQ9KaGg5iPeIkN15K0Wscg';
const service = 'f4ad9689-58ed-4112-8bb2-2cfe4af24483';
const railwayArgs = ['-p','19974952-914d-4072-9140-e62e5ed23c31','-e','73f7324a-a15f-4940-b2dc-d5bcb5510441','-s',service];
const run = (app,args,cwd=env.RUNNER_TEMP) => {
  try {
    return execFileSync(app,args,{cwd,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:720000}).trim();
  } catch { throw new Error('Command failed: '+app.split('/').at(-1)); }
};
const client = name => join(env.RUNNER_TEMP,'clients/node_modules/.bin',name);
const git = (...args) => run('git',args,env.GITHUB_WORKSPACE);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export function verifyPackage(m, bytes, commit, runId, attempt) {
  assert.match(commit,/^[a-f0-9]{40}$/);
  assert.match(m.file,/^[\w.-]+\.jar$/);
  assert.equal(m.commit,commit);
  assert.equal(m.ci.checkoutSha,commit);
  assert.equal(m.ci.runId,runId);
  assert.equal(m.ci.attempt,attempt);
  assert.equal(m.ci.job,'expanded');
  assert.equal(m.ci.ref,'refs/heads/main');
  assert.equal(m.ci.event,'push');
  assert.equal(m.gates.e2e.suite,'expanded');
  assert.equal(m.gates.backend.suite,'expanded');
  for(const key of ['frontend','backend','e2e']) assert.equal(m.gates[key].status,'passed');
  assert.equal(hash(bytes),m.sha256);
  assert.equal(m.gates.backend.jarSha256,m.sha256);
}

async function current() {
  assert.equal(env.GITHUB_REF,'refs/heads/main');
  assert.equal(env.GITHUB_EVENT_NAME,'push');
  assert.equal(env.GITHUB_REPOSITORY,'kaiqueGeraldo/controle-financeiro');
  assert.equal(git('rev-parse','HEAD'),sha);
  const res = await fetch('https://api.github.com/repos/'+env.GITHUB_REPOSITORY+'/git/ref/heads/main',
    {headers:{Authorization:'Bearer '+env.GH_TOKEN}});
  assert(res.ok && (await res.json()).object.sha === sha,'Superseded release');
}

async function lastRelease() {
  const read = async path => {
    const response = await fetch('https://api.github.com/repos/'+env.GITHUB_REPOSITORY+'/deployments'+path,
      {headers:{Authorization:'Bearer '+env.GH_TOKEN}});
    assert(response.ok,'Release history unavailable');
    return response.json();
  };
  const history = await read('?environment=Production&per_page=100');
  for (const entry of history) {
    if (entry.creator?.login !== 'github-actions[bot]' || entry.ref !== 'main' && entry.ref !== 'refs/heads/main') continue;
    const events = await read('/'+entry.id+'/statuses');
    if (events.some(event => event.state==='success' && event.creator?.login==='github-actions[bot]')) {
      assert.match(entry.sha,/^[a-f0-9]{40}$/);
      git('merge-base','--is-ancestor',entry.sha,sha);
      return entry.sha;
    }
  }
  assert(history.length<100,'No verified baseline in deployment history');
  return '8f9c58530d3489f8ac251d104687dd192f7f238e';
}

async function prepare() {
  const dir = join(env.RUNNER_TEMP,'verified');
  const m = JSON.parse(readFileSync(join(dir,'public/package-manifest.json')));
  assert.match(m.file,/^[\w.-]+\.jar$/);
  const jar = join(dir,m.file);
  verifyPackage(m,readFileSync(jar),sha,env.GITHUB_RUN_ID,env.GITHUB_RUN_ATTEMPT);
  // V16 and newer migrations already validated in production are pinned by tree.
  assert.equal(git('rev-parse',sha+':'+back+'/src/main/resources/db/migration'),'bffdaca670df63090b2da49d352896053f45b175','Database release requires review');
  const api = join(env.RUNNER_TEMP,'bundle',back);
  mkdirSync(api,{recursive:true});
  copyFileSync(jar,join(api,'api.jar'));
  writeFileSync(join(api,'Dockerfile'),[
    'FROM eclipse-temurin@sha256:85f00967bcc624fc19fa9c2cf124ea426a5363898e267141726f31f358c2e14b',
    'WORKDIR /app','COPY api.jar /app/app.jar',
    'RUN echo "'+m.sha256+'  /app/app.jar" | sha256sum -c -',
    'LABEL org.opencontainers.image.revision="'+sha+'" com.controlefinanceiro.jar.sha256="'+m.sha256+'"',
    'USER 10001:10001','ENV SPRING_PROFILES_ACTIVE=adoption','EXPOSE 8080',
    'ENTRYPOINT ["java","-jar","/app/app.jar"]',''
  ].join('\n'));
  const source = join(env.RUNNER_TEMP,'site');
  mkdirSync(source);
  git('archive','--format=tar','--output='+join(env.RUNNER_TEMP,'site.tar'),sha,front);
  run('tar',['-xf','site.tar','-C',source]);
  const previous = await lastRelease();
  const changed = path => git('diff','--name-only',previous,sha,'--',path).length>0;
  appendFileSync(env.GITHUB_ENV,'PUBLISH_API='+changed(back)+'\nPUBLISH_WEB='+changed(front)+'\n');
}

async function vercel(path) {
  assert(env.VERCEL_TOKEN);
  const res = await fetch('https://api.vercel.com/'+path+'?teamId='+team,{headers:{Authorization:'Bearer '+env.VERCEL_TOKEN}});
  assert(res.ok,'Vercel configuration unavailable');
  return res.json();
}

async function checkWeb() {
  const p = await vercel('v9/projects/'+project);
  assert(p.id===project && p.accountId===team && p.rootDirectory===front);
  assert.equal(p.ssoProtection?.deploymentType,'all_except_custom_domains');
  assert.equal(Object.keys(p.protectionBypass??{}).length,0);
  assert.equal(Object.keys(p.trustedSources??{}).length,0);
  const {envs} = await vercel('v9/projects/'+project+'/env');
  for(const key of ['BFF_UPSTREAM_ACCESS_KEY','BACKEND_API_URL']){
    const rows = envs.filter(e=>e.key===key);
    assert.equal(rows.length,1);
    assert.deepEqual(rows[0].target,['production']);
  }
}

async function web() {
  await checkWeb();
  const vc = args => run(client('vercel'),[...args,'--scope','kaiquedev','--token',env.VERCEL_TOKEN],join(env.RUNNER_TEMP,'site'));
  const url = new URL(vc(['deploy','--project',project,'--yes','--archive','tgz','--prod','--skip-domain','--meta','gitCommitSha='+sha]));
  assert.match(url.origin,/^https:\/\/controle-financeiro-[a-z0-9-]+\.vercel\.app$/);
  const d = await vercel('v13/deployments/'+url.hostname);
  assert(d.projectId===project && d.meta.gitCommitSha===sha && d.readyState==='READY' && d.target==='production');
  const response = await fetch(url.origin+'/auth',{redirect:'manual'});
  const target = new URL(response.headers.get('location'));
  assert([302,307].includes(response.status) && target.origin==='https://vercel.com' && target.pathname.startsWith('/sso-api'));
  await current();
  vc(['promote',url.origin,'--yes']);
  assert.equal((await vercel('v9/projects/'+project)).targets.production.id,d.id);
}

async function api() {
  assert(env.RAILWAY_TOKEN);
  const railway = args=>run(client('railway'),args,join(env.RUNNER_TEMP,'bundle'));
  const result = JSON.parse(railway(['up','--detach','--json','--message',sha,...railwayArgs]));
  const id = result.deploymentId;
  assert.match(id,/^[a-f0-9-]{36}$/);
  for(let i=0;i<90;i++){
    await sleep(5000);
    const deployments=JSON.parse(railway(['deployment','list',...railwayArgs,'--limit','5','--json']));
    const deployment=deployments.find(d=>d.id===id);
    if(!deployment) continue;
    if(deployment.status==='SUCCESS') return;
    assert(!['FAILED','CRASHED','REMOVED','SKIPPED','CANCELED'].includes(deployment.status),'Railway deployment unsuccessful');
  }
  throw new Error('Railway status unconfirmed');
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const action=process.argv[2];
  if(action!=='check-web') await current();
  await ({prepare,api,web,'check-web':checkWeb})[action]();
}
