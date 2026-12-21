import test from 'node:test';
import assert from 'node:assert/strict';
import {checkWeb,web,deploymentArgs} from './release-web.mjs';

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
