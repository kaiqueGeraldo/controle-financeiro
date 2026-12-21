import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const env = process.env;
const sha = env.GITHUB_SHA;
const front = 'controle-financeiro-frontend';
const back = 'controle-financeiro-backend';
import {checkApi,api} from './release-api.mjs';
import {checkWeb,web} from './release-web.mjs';
import {sourceFor} from './source.mjs';

const run = (app,args,cwd=env.RUNNER_TEMP) => {
  try {
    return execFileSync(app,args,{cwd,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:720000}).trim();
  } catch { throw new Error('Command failed: '+app.split('/').at(-1)); }
};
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

async function prepare() {
  const dir = join(env.RUNNER_TEMP,'verified');
  const m = JSON.parse(readFileSync(join(dir,'public/package-manifest.json')));
  assert.match(m.file,/^[\w.-]+\.jar$/);
  const jar = join(dir,m.file);
  verifyPackage(m,readFileSync(jar),sha,env.GITHUB_RUN_ID,env.GITHUB_RUN_ATTEMPT);
  const inputs = sourceFor(env.GITHUB_WORKSPACE);
  assert.equal(inputs.digest,m.sourceDigest,'Manifest does not match checked out sources');
  assert.equal(hash(JSON.stringify(m.sourceFiles)),inputs.digest);
  // V17 is the schema currently deployed.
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
    'ENTRYPOINT '+JSON.stringify(['sh','-ec','echo "'+m.sha256+'  /app/app.jar" | sha256sum -c - && exec java -jar /app/app.jar']),''
  ].join('\n'));
  const source = join(env.RUNNER_TEMP,'site');
  mkdirSync(source);
  git('archive','--format=tar','--output='+join(env.RUNNER_TEMP,'site.tar'),sha,front);
  run('tar',['-xf','site.tar','-C',source]);
}

export function requiresRelease(previous, target, folder, revision=git) {
  assert(/^[a-f0-9]{40}$/.test(previous ?? ''), 'Unknown deployed revision; reconcile before publishing');
  revision('merge-base','--is-ancestor',previous,target);
  return revision('rev-parse',previous+':'+folder)!==revision('rev-parse',target+':'+folder);
}

async function plan(name, folder, check) {
  const deployed=await check();
  const changed=requiresRelease(deployed.sha,sha,folder);
  console.log(name+' verified, deployed revision '+deployed.sha+', change required: '+changed);
  appendFileSync(env.GITHUB_ENV,'PUBLISH_'+name+'='+changed+'\n');
  appendFileSync(env.GITHUB_ENV,'PREVIOUS_'+name+'='+(deployed.id??deployed.active)+'\n');
}

async function publish(name, check, release) {
  const live=await check();
  assert.equal(live.id??live.active,env['PREVIOUS_'+name],'Provider changed after preflight');
  await current();
  await release(current);
  const updated=await check();
  assert.equal(updated.sha,sha,'Published revision not confirmed');
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const action=process.argv[2];
  await current();
  const steps={
    prepare,
    'check-api':()=>plan('API',back,checkApi),
    'check-web':()=>plan('WEB',front,checkWeb),
    api:()=>publish('API',checkApi,api),
    web:()=>publish('WEB',checkWeb,web)
  };
  assert(Object.hasOwn(steps,action));
  await steps[action]();
}
