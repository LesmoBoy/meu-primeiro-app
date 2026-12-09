'use strict';

// Only used by the synthetic, network-isolated GoTrue/PostgREST fixture.
module.exports = async function verifyBoundary({sql, request, fixture, uuid, check, requireTrue,
  author, moderator, reportId, exposed, events}) {
  const company = uuid();
  const other = uuid();
  sql(`insert into public.business_companies(id,name) values ('${company}','Focal'),('${other}','Outra')`);
  const accounts = [['author', author], ['moderator', moderator], ['anonymous', null]];
  for (const label of ['owner', 'manager', 'finance', 'driver', 'common']) {
    const id = uuid();
    sql(`insert into auth.users(id,email) values ('${id}','${label}@synthetic.example.test')`);
    if (label !== 'common') {
      sql(`insert into public.business_members(company_id,user_id,role,display_name)
           values ('${company}','${id}','${label}','Teste')`);
    }
    accounts.push([label, {id, session:fixture(id)}]);
  }
  const history = () => sql(`select jsonb_build_array(
    (select jsonb_agg(r order by id) from fuel_private.price_reports r),
    (select jsonb_agg(e order by id) from fuel_private.report_events e),
    (select jsonb_agg(d order by id) from fuel_private.denunciations d),
    (select jsonb_agg(o order by id) from public.fuel_price_observations o))`);
  const original = history();
  await check('schema selection and effective access for each synthetic identity', async () => {
    for (const [label, account] of accounts) {
      const privateTables = ['settings','import_runs','station_stage','observation_stage',
        'moderators','price_reports','report_events','denunciations'];
      for (const table of privateTables) {
        const reply = await request('GET','/'+table+'?limit=0',undefined,account?.session,
          {'Accept-Profile':'fuel_private'});
        const expected = exposed ? '42501' : 'PGRST106';
        requireTrue(reply.data.code === expected, 'SCHEMA_DENIAL_' + label + '_' + table);
        events.push({label,operation:'read-private-table',table,status:reply.status,code:reply.data.code});
      }
      // PostgREST uses one database role for all signed-in business identities.
      // Check actual catalog authorization without executing administrative writers.
      const dbRole = account ? 'authenticated' : 'anon';
      const functions = JSON.parse(sql(`select jsonb_object_agg(proname,
        has_function_privilege('${dbRole}',oid,'execute')) from pg_proc
        where pronamespace='fuel_private'::regnamespace`));
      const expectedFunctions=['begin_import','stage_import_batch','finalize_import',
        'redact_expired_identities','submit_report','denounce_report','moderate_report'].sort();
      requireTrue(JSON.stringify(Object.keys(functions).sort())===JSON.stringify(expectedFunctions)
        && Object.values(functions).every(allowed=>allowed===false),'PRIVATE_FUNCTION_ACL_' + label);
      events.push({label,operation:'effective-function-execute',dbRole,functions});
      if (['common','owner','manager','finance','driver'].includes(label)) {
        const result = await request('POST','/rpc/fuel_moderate_report',{
          expected_user_id:account.id,p_report_id:reportId,p_expected_revision:1,
          p_decision:'approved',p_reason:'Revisão sintética'},account.session);
        requireTrue(result.status===403 && result.data.code==='42501','ROLE_DENIAL_' + label);
        events.push({label,operation:'moderate-other-author',status:result.status,code:result.data.code});
        const companies = await request('GET','/business_companies?select=id',undefined,account.session);
        requireTrue(companies.status===200 && companies.data.length===(label==='common'?0:1)
          && companies.data.every(row=>row.id===company),'TENANT_MATRIX_' + label);
      }
    }
    requireTrue(history()===original,'UNEXPECTED_HISTORY_CHANGE');
  });
  await check('revoked community moderator loses moderation on a different author',async()=>{
    sql(`update fuel_private.moderators set active=false where user_id='${moderator.id}'`);
    const result=await request('POST','/rpc/fuel_moderate_report',{
      expected_user_id:moderator.id,p_report_id:reportId,p_expected_revision:1,
      p_decision:'approved',p_reason:'Revogação sintética'},moderator.session);
    requireTrue(result.status===403 && result.data.code==='42501' && history()===original,'REVOKED_MODERATOR');
    sql(`update fuel_private.moderators set active=true where user_id='${moderator.id}'`);
  });
};
