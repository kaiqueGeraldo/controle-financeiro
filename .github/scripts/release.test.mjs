import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyPackage,requiresRelease} from './release.mjs';

test('only the expanded JAR from the current main run can be published',()=>{
  const bytes=Buffer.from('fixture'),commit='1'.repeat(40);
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const m={file:'api.jar',commit,sha256,
    ci:{checkoutSha:commit,runId:'10',attempt:'1',job:'expanded',ref:'refs/heads/main',event:'push'},
    gates:{backend:{suite:'expanded',status:'passed',jarSha256:sha256},frontend:{status:'passed'},e2e:{status:'passed',suite:'expanded'}}};
  const verify=(data=m,jar=bytes)=>verifyPackage(data,jar,commit,'10','1');
  verify();
  assert.throws(()=>verify(m,Buffer.from('changed')));
  for(const change of [{attempt:'2'},{runId:'22'},{event:'pull_request'},{ref:'refs/heads/test'},{job:'linux'},{checkoutSha:'2'.repeat(40)}])
    assert.throws(()=>verify({...m,ci:{...m.ci,...change}}));
  for(const gate of Object.keys(m.gates)){
    const copy=structuredClone(m);
    copy.gates[gate].status='failed';
    assert.throws(()=>verify(copy));
  }
});


test('publish depends on required, only on main push and an explicit enable switch', async ()=>{
  const {readFileSync}=await import('node:fs');
  const text=readFileSync(new URL('../workflows/ci.yml',import.meta.url),'utf8').replaceAll('\r\n','\n');
  const [ci,deploy]=text.split('\n  publish:\n');
  assert.ok(deploy);
  assert.match(deploy,/^    needs: required$/m);
  assert.match(deploy,/^    if: github.event_name == 'push' && github.ref == 'refs\/heads\/main' && needs.required.result == 'success' && vars.CF_AUTO_DEPLOY == 'true'$/m);
  assert.match(deploy,/environment: Production/);
  assert.match(deploy,/cancel-in-progress: false/);
  assert.doesNotMatch(ci,/secrets\.(VERCEL_TOKEN|RAILWAY_TOKEN)/);
  assert.match(deploy,/name: expanded-tested-package-\$\{\{ github.run_id \}\}-\$\{\{ github.run_attempt \}\}-\$\{\{ github.sha \}\}/);
  assert.ok(deploy.indexOf('release.mjs api')<deploy.indexOf('release.mjs web'));
});

test('compare each live service separately and reject an unknown baseline',()=>{
  const a='a'.repeat(40),b='b'.repeat(40);
  const revision=(cmd,ref)=>cmd==='merge-base'?'':ref.endsWith(':web')?'unchanged':ref;
  assert.equal(requiresRelease(a,b,'api',revision),true);
  assert.equal(requiresRelease(a,b,'web',revision),false);
  assert.throws(()=>requiresRelease(null,b,'api',revision));
  assert.throws(()=>requiresRelease(a,b,'api',()=>{throw Error('diverged')}));
});

import {readFileSync} from 'node:fs';
test('both credentials are checked before any write, even without application changes',()=>{
  const publish=readFileSync(new URL('../workflows/ci.yml',import.meta.url),'utf8').split('  publish:').at(-1);
  const preflight=publish.split('      - name: Release verified API')[0];
  assert.match(preflight,/release.mjs check-api/);
  assert.match(preflight,/release.mjs check-web/);
  assert.doesNotMatch(preflight,/if: env.PUBLISH/);
  assert.equal((publish.match(/secrets.BFF_UPSTREAM_ACCESS_KEY/g)??[]).length,2);
});
