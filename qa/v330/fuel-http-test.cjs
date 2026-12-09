#!/usr/bin/env node
'use strict';
// Radar HTTP security regression: shared pinned local stack from v3.2.3.
// All accounts/prices/coordinates are synthetic. No external Google OIDC proof.
// Never accepts a remote DB/project, and never prints credentials or raw service errors.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {isDeepStrictEqual} = require('node:util');
const {spawn, spawnSync} = require('node:child_process');
const {randomBytes, randomUUID, createHmac, webcrypto, createHash} = require('node:crypto');
const ROOT = path.resolve(__dirname, '../..');
const PROJECT = 'https://auth-http-hml.supabase.co';
const STORAGE_KEY = 'minha-rodagem-supabase-auth-v1';
const IMAGES = Object.freeze({
  postgres: 'postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7',
  auth: 'supabase/gotrue:v2.199.0@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f',
  rest: 'postgrest/postgrest:v14.18@sha256:c7cd7e265a85b05248abf53f4473fcec7e327c282d0bd0cf60f1551996d09fcf',
  transport: 'python:3.13-alpine@sha256:9ef1a599f863231c3d91e941389bfdc4a2d6070557243d54df1a4e57015b960e'
});
const privateProfileTest = process.argv.includes('--sec01-private-profile');
const boundaryEvents = [];
const PREFIX = 'rodagem-fuel-http-' + randomBytes(6).toString('hex');
const TEMP = fs.mkdtempSync(path.join(os.tmpdir(), 'rodagem-auth-http-'));
fs.chmodSync(TEMP, 0o700);
const secret = randomBytes(48).toString('hex');
const databasePassword = randomBytes(32).toString('hex');
const zero = '00000000-0000-0000-0000-000000000000';
const A = randomUUID(), B = randomUUID();
const snapshot = {version: 1, settings: null, records: {versao: 1, registros: [{id:'hml-auth-day',tipo:'dia',data:'2026-11-26',ganhos:12345,combustivel:2300,outros:500,entregas:12,horas:800,km:9000}]}, routes: [], gpsPreferences: {enabled: false, mode: 'eco'}, journey: null};
const clients = [];
const resources = [];
const results = [];
const httpEvidence = [];
const residuals = [];
let authBase, restBase, currentTest = 'setup', cleaned = false;
function requireTrue(value, code) { if (!value) throw Object.assign(new Error(code), {safeCode: code}); }
function docker(args, input) {
  const result = spawnSync('docker', args, {input, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024});
  requireTrue(result.status === 0, 'DOCKER_COMMAND_FAILED');
  return result.stdout.trim();
}
function sql(statement) { return docker(['exec', '-i', PREFIX + '-db', 'psql', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'], statement); }
function envFile(name, entries) {
  const filename = path.join(TEMP, name + '.env');
  fs.writeFileSync(filename, Object.entries(entries).map(([k, v]) => k + '=' + v).join('\n') + '\n', {mode: 0o600});
  return filename;
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function jwt(payload, signingSecret = secret) {
  const body = [Buffer.from(JSON.stringify({alg: 'HS256', typ: 'JWT'})).toString('base64url'), Buffer.from(JSON.stringify(payload)).toString('base64url')].join('.');
  return body + '.' + createHmac('sha256', signingSecret).update(body).digest('base64url');
}
const anonKey = jwt({role: 'anon', iss: PROJECT + '/auth/v1', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 7200});
function fixture(id, options = {}) {
  const sessionId = randomUUID();
  // GoTrue v2.199.0 accepts its legacy lowercase 12-character refresh token format.
  const refreshToken = randomBytes(6).toString('hex');
  sql(`insert into auth.sessions(id,user_id,aal,created_at,updated_at,refreshed_at) values ('${sessionId}','${id}','aal1',now(),now(),now());
    insert into auth.refresh_tokens(instance_id,token,user_id,revoked,session_id,created_at,updated_at) values ('${zero}','${refreshToken}','${id}',false,'${sessionId}',now(),now());`);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + (options.expired ? -120 : 3600);
  const email = id === A ? 'a@synthetic.example.test' : 'b@synthetic.example.test';
  const accessToken = jwt({iss: PROJECT + '/auth/v1', sub: id, aud: 'authenticated', role: 'authenticated', email, iat: now - 180, exp: expiresAt, session_id: sessionId, aal: 'aal1', amr: [{method: 'oauth', timestamp: now - 180}], app_metadata: {provider: 'google', providers: ['google']}, user_metadata: {name: 'Synthetic Google account'}, is_anonymous: false});
  return {user: {id, email, role: 'authenticated', aud: 'authenticated', app_metadata: {provider: 'google', providers: ['google']}, user_metadata: {name: 'Synthetic Google account'}}, access_token: accessToken, refresh_token: refreshToken, token_type: 'bearer', expires_in: options.expired ? 0 : 3600, expires_at: expiresAt, sessionId};
}
function cleanup() {
  if (cleaned) return;
  cleaned = true;
  for (const client of clients) { try { client.auth.stopAutoRefresh(); } catch {} }
  for (const name of resources.reverse()) spawnSync('docker', ['rm', '-f', name], {stdio: 'ignore', timeout: 15000});
  fs.rmSync(TEMP, {recursive: true, force: true});
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
process.once('exit', cleanup);
// Docker networking in some managed runtimes cannot route an --internal bridge.
// All services instead share the DB's network=none namespace and speak loopback.
// Python only transports HTTP bytes; GoTrue, PostgREST and the vendored SDK are real.
const HTTP_TRANSPORT = `import sys,json,base64,http.client
q=json.load(sys.stdin)
c=http.client.HTTPConnection('127.0.0.1',q['port'],timeout=10)
try:
 c.request(q['method'],q['path'],body=base64.b64decode(q['body']) if q['body'] is not None else None,headers=q['headers'])
 r=c.getresponse()
 print('STATUS_'+str(r.status),file=sys.stderr,flush=True)
 print(json.dumps({'status':r.status,'headers':r.getheaders(),'body':base64.b64encode(r.read()).decode()}))
except Exception as e:
 print(type(e).__name__,file=sys.stderr,flush=True)
 sys.exit(1)
finally:
 c.close()
`;
async function localHttpFetch(input, init = {}) {
  const url = new URL(input);
  requireTrue(url.hostname === '127.0.0.1' && ['9999', '3000'].includes(url.port), 'LOCAL_LOOPBACK_REQUIRED');
  const request = {port: Number(url.port), method: init.method || 'GET', path: url.pathname + url.search, headers: Object.fromEntries(new Headers(init.headers)), body: init.body == null ? null : Buffer.from(init.body).toString('base64')};
  const raw = await new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', '-i', PREFIX + '-transport', 'python', '-c', HTTP_TRANSPORT], {stdio: ['pipe', 'pipe', 'pipe']});
    let stdout = '', diagnostic = '';
    const abort = () => child.kill('SIGKILL');
    if (init.signal?.aborted) abort();
    init.signal?.addEventListener('abort', abort, {once: true});
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { diagnostic += chunk; });
    child.on('error', () => reject(Object.assign(new Error('HTTP_TRANSPORT_FAILED'), {safeCode: 'HTTP_TRANSPORT_FAILED'})));
    child.on('close', code => {
      init.signal?.removeEventListener('abort', abort);
      if (code === 0) resolve(stdout);
      else {
        const safe = diagnostic.split('\n').filter(line => /^(STATUS_[0-9]{3}|[A-Za-z]{1,30}Error)$/.test(line)).join('_');
        reject(Object.assign(new Error('HTTP_TRANSPORT_FAILED'), {safeCode: 'HTTP_TRANSPORT_FAILED' + (safe ? '_' + safe : '')}));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
  const reply = JSON.parse(raw);
  return new Response([204, 205, 304].includes(reply.status) ? null : Buffer.from(reply.body, 'base64'), {status: reply.status, headers: reply.headers});
}
async function ready(url) {
  for (let n = 0; n < 40; n++) {
    try { if ((await localHttpFetch(url, {signal: AbortSignal.timeout(1000)})).ok) return; } catch {}
    await delay(250);
  }
  throw Object.assign(new Error('HTTP_SERVICE_NOT_READY'), {safeCode: 'HTTP_SERVICE_NOT_READY'});
}
function runContainer(name, image, environment, command = []) {
  resources.push(name);
  const network = name === PREFIX + '-db' ? 'none' : 'container:' + PREFIX + '-db';
  docker(['run', '-d', '--rm', '--log-driver', 'none', '--network', network, '--name', name, '--env-file', envFile(name, environment), image, ...command]);
}
async function start() {
  docker(['version', '--format', '{{.Server.Version}}']);
  // Pull once per pinned image, never retry a broken daemon or contact any Supabase project.
  for (const image of Object.values(IMAGES)) {
    const cached = spawnSync('docker', ['image', 'inspect', image], {stdio: 'ignore', timeout: 10000});
    if (cached.status !== 0) docker(['pull', image]);
  }
  runContainer(PREFIX + '-db', IMAGES.postgres, {POSTGRES_PASSWORD: databasePassword, POSTGRES_INITDB_ARGS: '--auth-host=scram-sha-256'});
  let readyDB = false;
  for (let n = 0; n < 40; n++) {
    const probe = spawnSync('docker', ['exec', PREFIX + '-db', 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], {stdio: 'ignore', timeout: 2000});
    if (probe.status === 0) { readyDB = true; break; }
    await delay(250);
  }
  requireTrue(readyDB, 'POSTGRES_NOT_READY');
  runContainer(PREFIX + '-transport', IMAGES.transport, {}, ['sleep', '7200']);
  sql(`create schema if not exists auth; create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role authenticator login noinherit password '${databasePassword}'; grant anon,authenticated to authenticator;
    grant usage on schema public to anon,authenticated;`);
  runContainer(PREFIX + '-auth', IMAGES.auth, {
    GOTRUE_API_HOST: '0.0.0.0', GOTRUE_API_PORT: 9999,
    API_EXTERNAL_URL: PROJECT + '/auth/v1', GOTRUE_SITE_URL: PROJECT,
    GOTRUE_DB_DRIVER: 'postgres', GOTRUE_DB_DATABASE_URL: `postgres://postgres:${databasePassword}@127.0.0.1:5432/postgres?sslmode=disable&search_path=auth`,
    DB_NAMESPACE: 'auth', GOTRUE_JWT_SECRET: secret, GOTRUE_JWT_EXP: 3600,
    GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_DISABLE_SIGNUP: true, GOTRUE_EXTERNAL_EMAIL_ENABLED: false, GOTRUE_EXTERNAL_PHONE_ENABLED: false,
    GOTRUE_EXTERNAL_GOOGLE_ENABLED: false, GOTRUE_EXTERNAL_FACEBOOK_ENABLED: false,
    GOTRUE_LOG_LEVEL: 'error', GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: true,
    GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: 0
  });
  authBase = 'http://127.0.0.1:9999';
  await ready(authBase + '/health');
  // PostgREST v14 passes all claims as JSON. Restore official compatible helpers after Auth migrations.
  sql(`create or replace function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'))::uuid $$;
    create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
    grant usage on schema auth to anon,authenticated; grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
    insert into auth.users(instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,is_super_admin,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,reauthentication_token,phone_change,phone_change_token)
    values ('${zero}','${A}','authenticated','authenticated','a@synthetic.example.test',now(),'{"provider":"google","providers":["google"]}','{"name":"Synthetic Google A","access_token":"redacted-fixture-field"}',false,now(),now(),'','','','','','','',''),
      ('${zero}','${B}','authenticated','authenticated','b@synthetic.example.test',now(),'{"provider":"google","providers":["google"]}','{"name":"Synthetic Google B"}',false,now(),now(),'','','','','','','','');
    insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    values ('${randomUUID()}','synthetic-google-a','${A}','{"sub":"synthetic-google-a","email":"a@synthetic.example.test","email_verified":true}','google',now(),now(),now()),
      ('${randomUUID()}','synthetic-google-b','${B}','{"sub":"synthetic-google-b","email":"b@synthetic.example.test","email_verified":true}','google',now(),now(),now());`);
  sql(fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8'));
  sql(fs.readFileSync(path.join(ROOT, 'supabase/enterprise.sql'), 'utf8'));
  sql(fs.readFileSync(path.join(ROOT, 'supabase/fuel.sql'), 'utf8'));
  sql(fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261209091232_fuel_private_boundary_hardening.sql'), 'utf8'));
  runContainer(PREFIX + '-rest', IMAGES.rest, {
    PGRST_DB_URI: `postgres://authenticator:${databasePassword}@127.0.0.1:5432/postgres`,
    PGRST_DB_SCHEMAS: privateProfileTest ? 'public,fuel_private' : 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: secret,
    PGRST_JWT_AUD: 'authenticated', PGRST_SERVER_PORT: 3000, PGRST_LOG_LEVEL: 'crit'
  });
  restBase = 'http://127.0.0.1:3000';
  await ready(restBase + '/');
}
function boot(initial, options = {}) {
  const storage = new Map();
  if (initial) storage.set(STORAGE_KEY, JSON.stringify(initial));
  const traffic = [];
  let client, profile = 'local-profile-a', hold;
  const localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key)};
  const routedFetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    requireTrue(url.origin === PROJECT, 'REMOTE_NETWORK_BLOCKED');
    const auth = url.pathname.startsWith('/auth/v1/');
    const rest = url.pathname.startsWith('/rest/v1/');
    requireTrue(auth || rest, 'UNEXPECTED_HTTP_ROUTE');
    const route = url.pathname.replace(auth ? '/auth/v1' : '/rest/v1', '');
    let response;
    try { response = await localHttpFetch((auth ? authBase : restBase) + route + url.search, init); }
    catch (error) {
      const code = typeof error.safeCode === 'string' && /^[A-Za-z0-9_]{1,100}$/.test(error.safeCode) ? error.safeCode : 'LOCAL_TRANSPORT_FAILURE';
      httpEvidence.push({route, method:init?.method || 'GET', status:null,code}); throw error;
    }
    let code = null;
    if (!response.ok) {
      try { const body = await response.clone().json(); if (/^[A-Za-z0-9_]{1,40}$/.test(body.code || '')) code = body.code; } catch {}
    }
    const event = {route, method: init?.method || 'GET', status: response.status, code};
    traffic.push(event); httpEvidence.push(event);
    if (hold && route === '/user') { const waiting = hold; hold = null; waiting.seen(); await waiting.promise; }
    return response;
  };
  const sandbox = {console: {log() {}, warn() {}, error() {}, debug() {}}, URL, TextEncoder, TextDecoder, AbortController, Headers, Request, Response,
    fetch: routedFetch, crypto: webcrypto, WebSocket, atob: value => Buffer.from(value, 'base64').toString('binary'),
    setTimeout, clearTimeout, setInterval: (...args) => { const timer = setInterval(...args); timer.unref(); return timer; }, clearInterval,
    queueMicrotask, localStorage, navigator: {}, document: {visibilityState: 'visible', addEventListener() {}, removeEventListener() {}}, addEventListener() {}, removeEventListener() {}};
  sandbox.window = sandbox;
  sandbox.location = {href: PROJECT + '/', hostname: new URL(PROJECT).hostname, protocol: 'https:', hash: '', search: ''};
  sandbox.RodagemProfiles = options.profiles || {current: () => ({id: profile}), assertCurrent() {}};
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/supabase/supabase.js'), 'utf8'), context, {timeout: 5000});
  const realCreate = sandbox.supabase.createClient;
  // Capture the REAL SDK client only for session fixture installation and low-level RLS probes.
  sandbox.supabase = {createClient: (...args) => {
    try { client = realCreate(...args); clients.push(client); return client; }
    catch (error) { throw Object.assign(new Error('SDK_CONSTRUCTOR_FAILED'), {safeCode: 'SDK_CONSTRUCTOR_' + error.name}); }
  }};
  sandbox.RodagemCloudConfig = {url: PROJECT, publishableKey: anonKey, providers: ['google']};
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'cloud-client.js'), 'utf8'), context, {timeout: 5000});
  return {api: sandbox.RodagemCloud, traffic, storage, get client() { return client; },
    switchProfile: () => { profile = 'local-profile-b'; },
    holdNextUser() { let release, seen; const promise = new Promise(resolve => { release = resolve; }); const arrived = new Promise(resolve => { seen = resolve; }); hold = {promise, seen}; return {release, arrived}; },
    async install(session) { await sandbox.RodagemCloud.getSession(); const result = await client.auth.setSession({access_token: session.access_token, refresh_token: session.refresh_token}); requireTrue(!result.error, 'SDK_SESSION_INSTALL_FAILED'); },
    cached() { const value = storage.get(STORAGE_KEY); return value ? JSON.parse(value) : null; }};
}
async function check(name, test) {
  currentTest = name;
  await test();
  results.push({test: name, passed: true});
  process.stdout.write('PASS ' + name + '\n');
}
async function rejectsCode(promise, accepted) {
  let error;
  try { await promise; } catch (cause) { error = cause; }
  const code = typeof error?.code === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(error.code) ? error.code : error ? 'UNCLASSIFIED' : 'NO_ERROR';
  requireTrue(error && accepted.includes(error.code), 'EXPECTED_PUBLIC_REJECTION_' + code);
}
function publicOnly(value) {
  const text = JSON.stringify(value);
  requireTrue(!text.includes('access_token') && !text.includes('refresh_token') && !text.includes(secret), 'PUBLIC_SESSION_LEAK');
}
async function directUser(token) { return localHttpFetch(authBase + '/user', {headers: token ? {Authorization: 'Bearer ' + token} : {}, signal: AbortSignal.timeout(5000)}); }
async function bootSync(session, rows) {
  const {boot:domBoot,flush} = await import('../harness.mjs');
  const store = new Map([['minha-rodagem-v1',JSON.stringify({versao:1,registros:rows})]]);
  const app = domBoot(store);
  const auth = boot(session,{profiles:app.window.RodagemProfiles});
  app.window.RodagemCloud = auth.api;
  app.window.RodagemCloudConfig = {url:PROJECT,providers:['google']};
  let confirmations = 0, reloads = 0;
  app.context.confirmar = async () => { confirmations++; return true; };
  app.context.location.reload = () => { reloads++; };
  vm.runInContext(fs.readFileSync(path.join(ROOT,'gps-core.js'),'utf8'),app.context);
  app.window.RodagemGeo = app.context.RodagemGeo;
  vm.runInContext(fs.readFileSync(path.join(ROOT,'backup-budget.js'),'utf8'),app.context);
  vm.runInContext(fs.readFileSync(path.join(ROOT,'cloud-sync.js'),'utf8'),app.context);
  await flush();
  await auth.api.getSession(); await flush();
  return {...app,auth,sync:app.window.RodagemSync,stats:()=>({confirmations,reloads})};
}
const STATION = '10000000-0000-4000-8000-000000000001';
const OFFICIAL_OBSERVATION = '20000000-0000-4000-8000-000000000001';
async function request(method,route,body,session=null,profileHeaders={}){
  const headers={'Content-Type':'application/json',...profileHeaders};if(session)headers.Authorization='Bearer '+session.access_token;
  const response=await localHttpFetch(restBase+route,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const data=await response.json();const event={route,method,status:response.status,code:response.ok?null:data.code||null};
  httpEvidence.push(event);return {status:response.status,data};
}
const search = (session=null,extra={})=>request('POST','/rpc/fuel_search_stations',{p_city:'CURITIBA',p_state:'PR',p_fuel:'gasolina-comum',...extra},session);
async function main(){
 await start();const sessionA=fixture(A),sessionB=fixture(B);
 const a=boot(sessionA),b=boot(sessionB);await a.api.getSession();await b.api.getSession();
 await check('real-GoTrue-verifies-synthetic-accounts-without-enabling-external-providers',async()=>{
  requireTrue((await a.api.verifySession(A)).user.id===A && (await b.api.verifySession(B)).user.id===B,'AUTH_VERIFY_REQUIRED');
  const settings=await localHttpFetch(authBase+'/settings');const value=await settings.json();
  requireTrue(value.external.google===false&&value.external.facebook===false&&value.external.email===false,'EXTERNAL_PROVIDER_ENABLED');
 });
 await check('default-off-sources-return-an-empty-catalog-over-real-HTTP',async()=>{
  const result=await search();requireTrue(result.status===200&&result.data.stations.length===0&&result.data.sources.length===0,'DEFAULT_SOURCE_GATE');
 });
 sql(`insert into public.fuel_data_sources(id,label,url,kind,synthetic,freshness_hours,redistribution_allowed,published) values
 ('hml-registry','Cadastro sintético de homologação','https://synthetic.example.test/registry','official',true,168,true,true),
 ('hml-official','Preços sintéticos de homologação','https://synthetic.example.test/prices','official',true,168,true,true);
 insert into public.fuel_stations(id,cnpj,name,city,state,latitude,longitude,coordinate_source,coordinate_confidence,coordinate_metadata,status,source_id,published)
 values('${STATION}','00000000000191','Posto sintético de homologação','CURITIBA','PR',-25.43,-49.27,'synthetic','declared','{"srid":"EPSG:4674","accuracyMeters":null,"validation":"synthetic","collectedOn":null,"source":"synthetic"}','active','hml-registry',true);
 insert into public.fuel_price_observations(id,station_id,station_cnpj,fuel,unit,price_micros,observed_on,imported_at,source_id,validation_status,published)
 values('${OFFICIAL_OBSERVATION}','${STATION}','00000000000191','gasolina-comum','L',5799000,current_date,now(),'hml-official','validated',true);`);
 await check('licensed-synthetic-catalog-is-public-exact-and-detached-from-user-identities',async()=>{
  const anon=await search(),authenticated=await search(sessionA);
  requireTrue(anon.status===200&&authenticated.status===200&&anon.data.stations.length===1,'PUBLIC_CATALOG_REQUIRED');
  requireTrue(anon.data.stations[0].observations[0].priceMicros===5799000&&anon.data.sources.every(s=>s.synthetic&&s.redistributionAllowed),'EXACT_PRICE_SOURCE_REQUIRED');
  const text=JSON.stringify(anon.data);requireTrue(!text.includes(A)&&!text.includes(B)&&!text.includes('user_id')&&!text.includes('access_token'),'PUBLIC_IDENTITY_LEAK');
 });
 await check('anonymous-and-authenticated-clients-cannot-edit-official-data-or-read-private-reports',async()=>{
  for(const session of [null,sessionA,sessionB]){
   for(const table of ['fuel_stations','fuel_data_sources','fuel_price_observations']){
    const reply=await request('PATCH','/'+table,{published:false},session);requireTrue(reply.status===401||reply.status===403,'OFFICIAL_DML_MUST_FAIL');
   }
   const hidden=await request('GET','/price_reports?select=*',undefined,session);requireTrue(hidden.status===404,'PRIVATE_REPORT_EXPOSED');
  }
 });
 await check('old-five-table-anonymous-permissions-and-personal-RLS-remain-closed',async()=>{
  for(const table of ['rodagem_sync','business_companies','business_members','business_entities','business_invites']){
   const reply=await request('GET','/'+table+'?select=*',undefined);requireTrue(reply.status===401||reply.status===403,'OLD_TABLE_ANON_ACCESS');
  }
  sql(`insert into public.rodagem_sync(user_id,payload) values('${A}','${JSON.stringify(snapshot).replaceAll("'","''")}'::jsonb)`);
  const result=await request('GET','/rodagem_sync?select=*',undefined,sessionB);requireTrue(result.status===200&&result.data.length===0,'PERSONAL_RLS_LEAK');
 });
 await check('query-bounds-pagination-and-unit-safety-are-validated-by-server',async()=>{
  for(const extra of [{p_city:null,p_state:null},{p_limit:101},{p_offset:5001},{p_fuel:null},{p_fuel:'electric'},{p_sort:'distance'},{p_latitude:0,p_longitude:0,p_radius_km:51}]){
   const reply=await search(null,extra);requireTrue(reply.status===400&&reply.data.code==='22023','QUERY_VALIDATION_REQUIRED');
  }
 });
 const reportBody=()=>({expected_user_id:A,p_station_id:STATION,p_fuel:'gasolina-comum',p_unit:'L',p_price_micros:5799000,p_observed_at:new Date().toISOString(),p_consent:true});
 await check('community-is-disabled-before-authentication-and-abuse-homologation',async()=>{
  const reply=await request('POST','/rpc/fuel_submit_report',reportBody(),sessionA);requireTrue(reply.status===403&&reply.data.code==='42501','COMMUNITY_MUST_START_OFF');
  requireTrue(sql('select count(*) from fuel_private.price_reports')==='0','REPORT_WRITTEN_WHILE_OFF');
 });
 sql("update fuel_private.settings set community_enabled=true; update public.fuel_data_sources set synthetic=true,redistribution_allowed=true,published=true where id='community';");
 await check('community-UID-consent-range-and-unit-cannot-be-manipulated',async()=>{
  for(const [body,session,code] of [[{...reportBody(),expected_user_id:B},sessionA,'28000'],[{...reportBody(),p_consent:false},sessionA,'22023'],[{...reportBody(),p_price_micros:1},sessionA,'22023'],[{...reportBody(),p_fuel:'gnv',p_unit:'L'},sessionA,'22023'],[reportBody(),null,null]]){
   const result=await request('POST','/rpc/fuel_submit_report',body,session);requireTrue([400,401,403].includes(result.status)&&(!code||result.data.code===code),'REPORT_VALIDATION_REQUIRED');
  }
 });
 const submitted=await request('POST','/rpc/fuel_submit_report',reportBody(),sessionA);const reportId=submitted.data.reportId;
 await check('a-valid-report-stays-pending-with-private-UID-and-duplicate-request-is-409',async()=>{
  requireTrue(submitted.status===200&&submitted.data.status==='pending'&&submitted.data.published===false,'REPORT_AUTO_PUBLISHED');
  const duplicate=await request('POST','/rpc/fuel_submit_report',reportBody(),sessionA);requireTrue(duplicate.status===409&&duplicate.data.code==='PT409','DUPLICATE_CONFLICT_REQUIRED');
  requireTrue(sql("select count(*) from public.fuel_price_observations where source_id='community'")==='0','UNMODERATED_PRICE_PUBLIC');
 });
 await check('company-owner-role-does-not-grant-fuel-moderation',async()=>{
  const company=await request('POST','/rpc/business_create_company',{expected_user_id:A,company_name:'Empresa sintética de homologação'},sessionA);requireTrue(company.status===200,'OWNER_FIXTURE_FAILED');
  const reply=await request('POST','/rpc/fuel_moderate_report',{expected_user_id:A,p_report_id:reportId,p_expected_revision:1,p_decision:'approved',p_reason:'Verificação sintética'},sessionA);requireTrue(reply.status===403,'COMPANY_OWNER_BECAME_MODERATOR');
 });
 sql(`insert into fuel_private.moderators(user_id)values('${B}')`);
 await require('../v331/sec01-http.cjs')({sql,request,fixture,uuid:randomUUID,check,requireTrue,
   author:{id:A,session:sessionA},moderator:{id:B,session:sessionB},reportId,exposed:privateProfileTest,events:boundaryEvents});
 const moderate=(revision,decision)=>request('POST','/rpc/fuel_moderate_report',{expected_user_id:B,p_report_id:reportId,p_expected_revision:revision,p_decision:decision,p_reason:'Verificação de homologação sintética'},sessionB);
 const approved=await moderate(1,'approved');const observationId=approved.data.observationId;
 await check('private-moderator-can-publish-a-community-observation-without-overwriting-official-price',async()=>{
  requireTrue(approved.status===200&&approved.data.revision===2,'MODERATION_APPROVAL_FAILED');
  const rows=(await search()).data.stations[0].observations;requireTrue(rows.some(o=>o.sourceId==='hml-official'&&o.priceMicros===5799000)&&rows.some(o=>o.sourceId==='community'),'OFFICIAL_OVERWRITTEN');
  const text=JSON.stringify(rows);requireTrue(!text.includes(A)&&!text.includes(B),'AUTHOR_UID_PUBLISHED');
  const stale=await moderate(1,'rejected');requireTrue(stale.status===409&&stale.data.code==='PT409','MODERATION_CAS_FAILED');
 });
 await check('report-denunciation-and-withdrawal-keep-history-and-the-official-observation',async()=>{
  const denunciation=await request('POST','/rpc/fuel_denounce_observation',{expected_user_id:B,p_observation_id:observationId,p_reason:'Valor divergente no teste de homologação'},sessionB);requireTrue(denunciation.status===200,'DENUNCIATION_FAILED');
  requireTrue((await moderate(2,'rejected')).status===200,'WITHDRAWAL_FAILED');
  const rows=(await search()).data.stations[0].observations;requireTrue(rows.length===1&&rows[0].id===OFFICIAL_OBSERVATION,'WITHDRAWAL_CHANGED_OFFICIAL');
  requireTrue(sql('select count(*) from fuel_private.report_events')==='4','AUDIT_HISTORY_MISSING');
 });
 await check('hourly-account-rate-limit-is-a-real-HTTP429-and-preserves-previous-reports',async()=>{
  for(const price of [5700000,5600000])requireTrue((await request('POST','/rpc/fuel_submit_report',{...reportBody(),p_price_micros:price},sessionA)).status===200,'RATE_FIXTURE_FAILED');
  const blocked=await request('POST','/rpc/fuel_submit_report',{...reportBody(),p_price_micros:5500000},sessionA);requireTrue(blocked.status===429&&blocked.data.code==='PT429','HTTP_RATE_LIMIT_REQUIRED');
  requireTrue(sql('select count(*) from fuel_private.price_reports')==='3','RATE_CHANGED_PREVIOUS_REPORTS');
 });
 await check('license-withdrawal-hides-catalog-over-HTTP-and-never-deletes-history',async()=>{
  sql("update public.fuel_data_sources set published=false where id='hml-registry'");
  requireTrue((await search()).data.stations.length===0,'WITHDRAWN_SOURCE_VISIBLE');
  requireTrue(sql('select count(*) from public.fuel_stations')==='1'&&sql('select count(*) from fuel_private.price_reports')==='3','WITHDRAWAL_DELETED_ROWS');
 });
 const report={boundaryEvents,privateProfileTest,head:process.env.GITHUB_SHA||null,run:process.env.GITHUB_RUN_ID||null,classification:'local-real-GoTrue-PostgREST-SDK-HTTP-synthetic-Radar',passed:results.length,failed:0,results,http:httpEvidence,
  externalGoogleOIDC:false,physicalDevice:false,productionChanged:false,realFinancialData:false,externalProvidersDisabled:true,images:IMAGES,
  sourceSha256:Object.fromEntries(['supabase/fuel.sql','supabase/migrations/20261209091232_fuel_private_boundary_hardening.sql','supabase/migrations/20261127081415_fuel_radar_isolated.sql','cloud-client.js','qa/v330/fuel-http-test.cjs'].map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(ROOT,n))).digest('hex')]))};
 fs.writeFileSync(path.join(ROOT,privateProfileTest?'qa/v331/sec01-private-http-report.json':'qa/v330/fuel-http-report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:results.length,failed:0,httpEvents:httpEvidence.length,realAuthHTTP:true,syntheticOnly:true}));
}
main().catch(error=>{process.stderr.write(JSON.stringify({failed:1,test:currentTest,code:error.safeCode||'CHECK_FAILED',passed:results.length})+'\n');process.exitCode=1;}).finally(cleanup);
