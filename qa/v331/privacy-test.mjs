import {boot} from '../harness.mjs';
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const KEY='minha-rodagem-fuel-public-v1',PREF='minha-rodagem-fuel-privacy-v1';
const fixture=JSON.parse(fs.readFileSync('qa/v330/demo-catalog.json'));
const passed=[];
function setup(enabled=true){const store=new Map([['minha-rodagem-v1','synthetic-finance'],['minha-rodagem-supabase-auth-v1','synthetic-auth'],['minha-rodagem-business-v1','synthetic-company']]);const a=boot();for(const [k,v] of store)a.store.set(k,v);a.window.RodagemFuelConfig={enabled,cacheTtlMs:1000};for(const n of ['fuel-core.js','fuel-cache.js'])vm.runInContext(fs.readFileSync(n,'utf8'),a.context,{filename:n});return {...a,api:a.window.RodagemFuelCache,protected:store};}
function check(name,fn){fn();passed.push(name);}
function preserved(a){for(const [k,v] of a.protected)assert.equal(a.store.get(k),v,k);}
check('exclusive clear works with the feature off and preserves protected keys',()=>{const a=setup(false);a.store.set(KEY,'synthetic');a.api.clear();assert.equal(a.store.has(KEY),false);preserved(a);});
check('opt out removes the existing page and blocks further reads/writes',()=>{const a=setup();a.api.write(fixture,{now:1000});a.api.setPrivacy({offlineEnabled:false,strictExpiry:true});assert.equal(a.store.has(KEY),false);assert.equal(a.api.write(fixture,{now:2000}),false);assert.equal(a.api.read({now:2000}),null);preserved(a);});
check('explicit strict expiry removes only the expired public page',()=>{const a=setup();a.api.setPrivacy({offlineEnabled:true,strictExpiry:true});a.api.write(fixture,{now:1000});assert.ok(a.api.read({now:2000}));assert.equal(a.api.read({now:2001}),null);assert.equal(a.store.has(KEY),false);assert.ok(a.store.has(PREF));preserved(a);});
check('legacy stale-cache choice stays explicit and labelled expired',()=>{const a=setup();a.api.setPrivacy({offlineEnabled:true,strictExpiry:false});a.api.write(fixture,{now:1000});assert.equal(a.api.read({now:2001}).expired,true);preserved(a);});
check('invalid preferences fail closed and cannot be silently coerced',()=>{const a=setup();a.store.set(PREF,'broken');assert.equal(a.api.privacy().offlineEnabled,false);assert.throws(()=>a.api.setPrivacy({offlineEnabled:'true',strictExpiry:true}));preserved(a);});
check('settings controls perform real selective cleanup even when the Radar is off',()=>{const a=setup(false);a.store.set(KEY,'synthetic');a.get('radar-cache-clear').click();assert.equal(a.store.has(KEY),false);assert.match(a.get('radar-privacy-status').textContent,/apagado/);preserved(a);});
check('saving disabled offline preference from Settings is effective',()=>{const a=setup();a.get('radar-offline-enabled').checked=false;a.get('radar-strict-expiry').checked=true;a.get('radar-privacy-save').click();assert.deepEqual(JSON.parse(JSON.stringify(a.api.privacy())),{offlineEnabled:false,strictExpiry:true});preserved(a);});
const sourceSha256=Object.fromEntries(['fuel-cache.js','qa/v331/privacy-test.mjs'].map(n=>[n,createHash('sha256').update(fs.readFileSync(n)).digest('hex')]));
fs.writeFileSync('qa/v331/privacy-report.json',JSON.stringify({finding:'PRIV-01',classification:'local-real-cache-module-with-simulated-DOM-storage-synthetic-data',passed,failed:0,sourceSha256,physicalDevice:false,browserExecuted:false,crossTabVerified:false,productionChanged:false},null,2)+'\n');console.log('PASS',passed.length,'PRIV-01 groups');
