import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyPackage} from './release.mjs';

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
