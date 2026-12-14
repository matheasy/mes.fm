/* node tool_apps_src/hive-security-tests.js */
'use strict';
var S = require('./hive-security/lib.js'), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL', m); } }
var NOW = Date.parse('2026-12-13T00:00:00Z');
function acc(o) {
	return Object.assign({ name: 'alice', memo_key: 'STM' + 'M'.repeat(50), recovery_account: 'hive.recovery', created: '2020-01-01T00:00:00', last_owner_update: '2021-01-01T00:00:00',
		last_account_update: '2026-01-01T00:00:00', json_metadata: '{"x":1}', vesting_withdraw_rate: '0.000000 VESTS', proxy: '',
		owner: { weight_threshold: 1, account_auths: [], key_auths: [['STM' + 'O'.repeat(50), 1]] },
		active: { weight_threshold: 1, account_auths: [], key_auths: [['STM' + 'A'.repeat(50), 1]] },
		posting: { weight_threshold: 1, account_auths: [], key_auths: [['STM' + 'P'.repeat(50), 1]] } }, o || {});
}
var live = { name: 'hive.recovery', last_post: '2026-12-01T00:00:00', last_vote_time: '2026-12-01T00:00:00', last_account_update: '2025-01-01T00:00:00', created: '2020-01-01T00:00:00' };
// input
ok(S.parseInput('@Mes') === 'mes', 'at name'); ok(S.parseInput('https://peakd.com/@helios.trader/wallet') === 'helios.trader', 'link');
ok(S.parseInput('x') === '', 'too short'); ok(S.parseInput('  dlmmqb ') === 'dlmmqb', 'trim');
// clean account
var f = S.analyze({ acc: acc(), now: NOW, svc: { 'hive.recovery': live } });
ok(S.score(f).lvl === 'ok', 'clean ok'); ok(f.some(function (x) { return /No warning/.test(x.title); }), 'no warning line');
// helios.trader in active
var a1 = acc({ active: { weight_threshold: 1, account_auths: [['helios.trader', 1]], key_auths: [['STM' + 'A'.repeat(50), 1]] } });
f = S.analyze({ acc: a1, now: NOW, svc: { 'hive.recovery': live } });
var h = f.filter(function (x) { return x.lvl === 'high'; });
ok(h.length === 1 && /helios\.trader/.test(h[0].title) && /closed/.test(h[0].title), 'helios flagged');
ok(h[0].act && h[0].act.type === 'remove' && h[0].act.role === 'active', 'remove action');
// remove op
var r = S.removeOp(a1, 'active', 'helios.trader');
ok(r.ok && r.op[0] === 'account_update' && r.op[1].active.account_auths.length === 0 && r.op[1].active.key_auths.length === 1, 'remove op');
ok(r.op[1].memo_key === a1.memo_key && r.op[1].json_metadata === '{"x":1}' && !r.op[1].owner && !r.op[1].posting, 'op keeps memo/json, only active');
ok(!S.removeOp(a1, 'owner', 'helios.trader').ok, 'owner refused');
ok(!S.removeOp(a1, 'active', 'nobody').ok, 'missing refused');
// threshold protection: account auth is the only way to reach threshold 2
var a2 = acc({ active: { weight_threshold: 2, account_auths: [['bob', 1]], key_auths: [['STM' + 'A'.repeat(50), 1]] } });
ok(!S.removeOp(a2, 'active', 'bob').ok, 'would break threshold');
// posting: known ok service, unknown, idle
var a3 = acc({ posting: { weight_threshold: 1, account_auths: [['ecency.app', 1], ['randomapp', 1], ['oldtool', 1], ['busy.app', 1]], key_auths: [['STM' + 'P'.repeat(50), 1]] } });
f = S.analyze({ acc: a3, now: NOW, svc: { 'hive.recovery': live, randomapp: { last_post: '2026-11-01T00:00:00' }, oldtool: { last_post: '2022-01-01T00:00:00', created: '2019-01-01T00:00:00' } } });
function find(re) { return f.filter(function (x) { return re.test(x.title); })[0]; }
ok(find(/Ecency/).lvl === 'ok', 'ecency ok'); ok(find(/@randomapp/).lvl === 'low', 'unknown low'); ok(find(/@oldtool/).lvl === 'med', 'idle med'); ok(find(/@busy\.app/).lvl === 'med', 'closed posting med');
// keys
var a4 = acc({ active: { weight_threshold: 1, account_auths: [], key_auths: [['STM' + 'O'.repeat(50), 1]] } });
f = S.analyze({ acc: a4, now: NOW, svc: { 'hive.recovery': live } });
ok(f.some(function (x) { return x.lvl === 'high' && /Owner key is also/.test(x.title); }), 'owner reuse');
var a5 = acc({ active: { weight_threshold: 1, account_auths: [], key_auths: [['STM' + 'A'.repeat(50), 1], ['STM' + 'X'.repeat(50), 1]] } });
f = S.analyze({ acc: a5, now: NOW, svc: { 'hive.recovery': live } });
ok(f.some(function (x) { return x.lvl === 'high' && /2 keys/.test(x.title); }), 'extra key');
ok(f.some(function (x) { return /2 keys/.test(x.title); }) && S.removeFrom(S.parseAccount(a5).roles.active, 'STM' + 'X'.repeat(50), true).ok, 'can drop extra key');
var a6 = acc({ memo_key: 'STM' + 'P'.repeat(50) });
f = S.analyze({ acc: a6, now: NOW, svc: { 'hive.recovery': live } });
ok(f.some(function (x) { return /memo key is the same/.test(x.title); }), 'memo reuse');
f = S.analyze({ acc: acc(), now: NOW, svc: { 'hive.recovery': live }, refs: { ['STM' + 'A'.repeat(50)]: ['alice', 'mallory'] } });
ok(f.some(function (x) { return /also controls @mallory/.test(x.title); }), 'key refs');
// recovery / owner / routes
f = S.analyze({ acc: acc({ recovery_account: 'steem' }), now: NOW, svc: { steem: { last_post: '2018-01-01T00:00:00', created: '2016-01-01T00:00:00' } } });
ok(f.some(function (x) { return /recovery account @steem looks inactive/.test(x.title); }), 'idle recovery');
f = S.analyze({ acc: acc(), now: NOW, svc: { 'hive.recovery': live }, recReq: [{ recovery_account: 'evil', effective_on: '2026-12-30T00:00:00' }], ownerHist: [{ last_valid_time: '2026-12-10T00:00:00' }],
	routes: [{ to_account: 'evil', percent: 10000 }], rec: [{ to: 'peakd', amount: { amount: '2500', precision: 3, nai: '@@000000013' }, recurrence: 720, remaining_executions: 10 }] });
ok(f.filter(function (x) { return x.lvl === 'high'; }).length === 3, 'rec req + owner hist + route high');
ok(f.some(function (x) { return /2\.500 HBD to @peakd/.test(x.title); }), 'recurrent');
ok(S.score(f).word === 'Act now', 'score');
// power down
f = S.analyze({ acc: acc({ vesting_withdraw_rate: '1234.500000 VESTS' }), now: NOW, svc: { 'hive.recovery': live } });
ok(f.some(function (x) { return /power down is running/.test(x.title); }), 'power down');
// filter
var fl = S.opFilter(['account_update', 'recurrent_transfer']);
ok(fl[0] === Math.pow(2, 10) + Math.pow(2, 49) && fl[1] === 0, 'op filter');
ok(Number.isSafeInteger(S.opFilter()[0]), 'filter safe int');
// describe
var d = S.describe([5, { timestamp: '2026-09-01T00:00:00', trx_id: 'ab', op: ['account_update', { account: 'alice', active: { account_auths: [['helios.trader', 1]], key_auths: [] } }] }]);
ok(/Active apps now: @helios\.trader/.test(d.text) && d.type === 'account_update', 'describe update');
ok(/30 days/.test(S.describe([1, { op: ['change_recovery_account', { new_recovery_account: 'x' }] }]).text), 'describe recovery');
// names / keys to fetch
ok(S.namesToFetch(a3).sort().join() === 'busy.app,ecency.app,hive.recovery,oldtool,randomapp', 'names');
var ks = S.allKeys(acc({ memo_key: 'STM5tEceYhZhnDDv3nN5dwdbcBYd3fV87Ejbk35fuH4Nz2xKZzdw2' })); ok(ks.length === 3 && ks.indexOf('STM' + 'O'.repeat(50)) < 0, 'keys (only real base58 keys)');
// service table sanity
Object.keys(S.KNOWN).forEach(function (k) { ok(S.validName(k) && /^(ok|closed|gone)$/.test(S.KNOWN[k].st), 'known ' + k); });
console.log(n - bad + '/' + n + ' passed'); process.exit(bad ? 1 : 0);
