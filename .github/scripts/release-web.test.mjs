import test from 'node:test';
import assert from 'node:assert/strict';
import {checkWeb,web,stage,deploymentArgs} from './release-web.mjs';

const projectId='prj_OdfwpJWp3wv8ZgfpcjVEBscrj03r';
const alias='controle-financeiro-kaiquedev.vercel.app';
const redirect='controle-financeiro-three-black.vercel.app';
const old='dpl_old', next='dpl_next', sha='a'.repeat(40);

function fixture(){
  const envs=['BFF_UPSTREAM_ACCESS_KEY','BACKEND_API_URL'].map(key=>({key,target:['production'],type:'sensitive'}));
  const project={id:projectId,accountId:'team_XIdQ9KaGg5iPeIkN15K0Wscg',rootDirectory:'controle-financeiro-frontend',
    targets:{production:{id:'dpl_default'}},ssoProtection:{deploymentType:'all_except_custom_domains'}};
  const active={deploymentId:old,projectId,alias};
  const legacy={projectId,alias:redirect,redirect:alias};
  const data={projectId,readyState:'READY',target:'production',url:'controle-financeiro-example.vercel.app',alias:[]};
  const staged={...data,id:next,meta:{gitCommitSha:sha}};
  const writes=[], probes=[];
  const api=async (path,body)=>{
    switch(path){
      case 'v9/projects/'+projectId: return project;
      case 'v9/projects/'+projectId+'/env': return {envs};
      case 'v4/aliases/'+alias: return active;
      case 'v4/aliases/'+redirect: return legacy;
      case 'v13/deployments/'+old: return {...data,id:old,meta:{gitCommitSha:'b'.repeat(40)}};
      case 'v13/deployments/'+next: return staged;
      case 'v2/deployments/'+next+'/aliases':
      case 'v2/deployments/'+old+'/aliases':
        assert.deepEqual(body,{alias});
        active.deploymentId=path.split('/')[2];
        writes.push(active.deploymentId);
        return;
      default: throw Error('Unexpected path '+path);
    }
  };
  return {api,check:async host=>probes.push(host),deploy:()=>next,sha,writes,probes,project,legacy,active,envs,staged};
}
const current=async()=>{};
test('stage uses the approved origin and does not assign domains or pass credentials via argv',()=>{
  const args=deploymentArgs(sha);
  assert(args.includes('--skip-domain') && args.includes('--prod') && !args.includes('--token'));
  assert(args.includes('BACKEND_API_URL=https://controle-financeiro-production-aa40.up.railway.app'));
  assert(args.includes('gitCommitSha='+sha));
});
test('only the protected alias moves and its actual revision is verified',async()=>{
  const f=fixture();
  assert.equal((await checkWeb(f)).sha,'b'.repeat(40));
  await web(current,f);
  assert.deepEqual(f.writes,[next]);
  assert(f.probes.includes(f.staged.url) && f.probes.at(-1)===alias);
  assert.equal((await checkWeb(f)).sha,sha);
});
test('wrong scope, lost redirect, unsafe staging, wrong SHA or replaced alias block promotion',async()=>{
  for(const change of [
    f=>f.envs[0].target.push('preview'),f=>f.envs[0].type='plain',f=>f.envs.pop(),
    f=>f.project.ssoProtection=null,f=>f.project.protectionBypass={other:true},f=>f.legacy.redirect=null,
    f=>f.staged.meta.gitCommitSha='c'.repeat(40),f=>f.staged.alias.push(alias),f=>f.staged.projectId='other',
    f=>f.deploy=()=>{ f.active.deploymentId=next; return next; },
    f=>f.check=host=>{ if(host===f.staged.url) throw Error('missing SSO'); }
  ]){
    const f=fixture(); change(f);
    await assert.rejects(web(current,f));
    assert.deepEqual(f.writes,[]);
  }
});
test('loss of acknowledgement, failed SSO or stale main restores prior protected deployment',async()=>{
  for(const change of ['network','sso','stale']){
    const f=fixture(), previous=f.api;
    if(change==='network') f.api=async (...args)=>{
      const value=await previous(...args);
      if(args[1] && f.active.deploymentId===next) throw Error('lost response');
      return value;
    };
    if(change==='sso') f.check=()=>{ if(f.active.deploymentId===next) throw Error('SSO failed'); };
    await assert.rejects(web(()=>{ if(change==='stale' && f.active.deploymentId===next) throw Error('superseded'); },f),/previous protected alias verified/);
    assert.deepEqual(f.writes,[next,old]);
  }
});
test('a concurrent external change is never rolled back',async()=>{
  const f=fixture();
  await assert.rejects(web(()=>{
    if(f.active.deploymentId===next){f.active.deploymentId='dpl_external';throw Error('changed');}
  },f),/manual reconciliation/);
  assert.deepEqual(f.writes,[next]);
});

test('CLI uses pinned IDs, returns immediately and isolates credentials',()=>{
  const input={RUNNER_TEMP:'tmp',VERCEL_TOKEN:'test-only',GH_TOKEN:'unrelated'};
  for(const payload of [{id:next},{deployment:{id:next}}]){
    const result=stage(sha,(_file,args,{env,stdio})=>{
      assert.equal(env.VERCEL_PROJECT_ID,projectId);
      assert.equal(env.VERCEL_ORG_ID,fixture().project.accountId);
      assert.equal(env.VERCEL_TOKEN,input.VERCEL_TOKEN);
      assert.equal(env.GH_TOKEN,undefined);
      assert.deepEqual(stdio,['ignore','pipe','pipe']);
      assert(args.includes('--no-wait') && args.includes('--json'));
      assert(!args.includes('--scope') && !args.includes('--project') && !args.join(' ').includes(input.VERCEL_TOKEN));
      return JSON.stringify(payload);
    },input);
    assert.equal(result,next);
  }
});
test('staging errors only expose fixed diagnostic categories',()=>{
  const secret='private-value';
  for(const [error,category] of [
    [{code:'ETIMEDOUT'},'upload timeout'],[{code:'ENOENT'},'CLI unavailable'],
    [{stdout:JSON.stringify({reason:'upload_failed',message:secret})},'upload_failed'],
    [{stdout:JSON.stringify({reason:secret})},'CLI execution'],[{status:2},'CLI arguments']
  ]){
    assert.throws(()=>stage(sha,()=>{throw Object.assign(Error(secret),{stderr:secret},error);},{RUNNER_TEMP:'tmp'}),
      {message:'Protected frontend staging failed: '+category});
  }
  for(const raw of [secret,'null',JSON.stringify({status:'error',id:next,message:secret})]){
    assert.throws(()=>stage(sha,()=>raw,{RUNNER_TEMP:'tmp'}),/invalid CLI JSON|Invalid CLI deployment response/);
  }
});
test('only a ready deployment can reach SSO checks and promotion',async()=>{
  for(const state of ['READY','ERROR','CANCELED','UNKNOWN']){
    const f=fixture(),states=['QUEUED','INITIALIZING','BUILDING',state];
    f.staged.alias=[alias];
    f.staged.readyState=states.shift();
    f.pause=async ms=>{
      assert.equal(ms,5000);
      assert.deepEqual(f.writes,[]);
      assert(!f.probes.includes(f.staged.url));
      f.staged.readyState=states.shift();
      f.staged.alias=[];
    };
    if(state==='READY') await web(current,f);
    else await assert.rejects(web(current,f),/build failed/);
    assert.deepEqual(states,[]);
    assert.deepEqual(f.writes,state==='READY'?[next]:[]);
  }
});
test('upload and build share the staging timeout without alias writes',async t=>{
  const f=fixture();
  let now=0;
  t.mock.method(Date,'now',()=>now);
  f.deploy=()=>{ now+=715000; return next; };
  f.staged.readyState='BUILDING';
  f.pause=async ms=>{ now+=ms; };
  await assert.rejects(web(current,f),/build timed out/);
  assert.equal(now,720000);
  assert.deepEqual(f.writes,[]);
});
