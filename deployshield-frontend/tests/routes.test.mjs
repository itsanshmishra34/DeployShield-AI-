import test from 'node:test';
import assert from 'node:assert/strict';
import {appPage} from '../src/lib/routes.ts';
test('recognized workspace links resolve to a known page',()=>{
  assert.equal(appPage('/app/releases'),'releases');
  assert.equal(appPage('/dashboard'),'overview');
  assert.equal(appPage('/projects'),'projects');
});
test('untrusted return paths cannot escape the app allowlist',()=>{
  for(const path of ['//example.test','https://example.test/app/releases','/login','/app/unknown','/app/../login','/app/%2fexternal']) assert.equal(appPage(path),undefined);
});
