const X = require('./crypto-explorer/lib.js'); let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const d = (q, h) => X.detect(q, h), k = x => x.err ? 'err' : x.secret ? 'secret' : x.kind + ':' + x.chains.join('/');
ok(k(d('rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh')) === 'acct:xrp', 'xrp'); ok(k(d('34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo')) === 'acct:btc', 'btc p2sh'); ok(k(d('BC1QUW75PE7JX07492EFD3E0YYZAFKXZ8M6NMRJ09C')) === 'acct:btc', 'bech32 upper');
ok(k(d('@mes')) === 'acct:hive' && d('@MES').q === 'mes', 'hive @'); ok(k(d('mes')) === 'acct:hive', 'hive'); ok(k(d('leo.voter')) === 'acct:hive', 'hive dot'); ok(k(d('ab')) === 'err', 'short name');
ok(k(d('981,661')) === 'block:btc/xrp/hive', 'block any'); ok(k(d('112855891')) === 'block:xrp/hive', 'big block'); ok(k(d('5', 'hive')) === 'block:hive', 'hint');
ok(k(d('d0e98713bd39955a0ab7dfb546a272e71e5fb45a')) === 'tx:hive', 'hive tx'); ok(k(d('AE166C17512BD9EE1758FC433DEAD3D052D072A3C08BE2DB5C08B68011D03A87')) === 'tx:xrp/btc', 'xrp tx first');
ok(k(d('d24468f85bbf141acf2a506a59191d278dcccf9eb5a71dc937a08769f3df6506')) === 'tx:btc/xrp', 'btc tx first'); ok(k(d('00000000000000000001902ceb1989a66f732788893784b67e9da7cf25260181')) === 'block:btc', 'btc block hash');
ok(k(d('https://xrpscan.com/account/rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh')) === 'acct:xrp', 'link'); ok(k(d('https://peakd.com/@mes')) === 'acct:hive', 'peakd link'); ok(k(d('0x52908400098527886E0F7030069857D2E4169EE7')) === 'err', 'eth');
// made-up strings with the shape of secrets
ok(k(d('s' + 'n'.repeat(28))) === 'secret', 'seed'); ok(k(d('5J' + 'a'.repeat(49))) === 'secret', 'wif'); ok(k(d('K' + 'a'.repeat(51))) === 'secret', 'wif k'); ok(k(d('P5J' + 'a'.repeat(49))) === 'secret', 'master'); ok(k(d(Array(12).fill('apple').join(' '))) === 'secret', 'words'); ok(k(d('steemit')) === 'acct:hive', 'name with s is fine');
// XRP
const me = 'rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh', o = { meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '31248984', AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'AccountRoot', FinalFields: { Account: me, Balance: '40925799417' }, PreviousFields: { Balance: '40894550433' } } }] }, tx: { TransactionType: 'Payment', Account: 'rLSn6Z3T8uCxbcd1oxwfGQN1Fdn5CyGujK', Destination: me, DestinationTag: 107322063, Fee: '6000', hash: 'AB', date: 851586770, Amount: '99999999' } };
let r = X.xrpTx(o, me); ok(r.dir === 'in' && r.amt === 31.248984 && r.cur === 'XRP' && r.tag === 107322063, 'xrp in, delivered amount wins'); ok(new Date(r.t).toISOString() === '2026-12-26T07:52:50.000Z', 'xrp time');
ok(Math.abs(X.xDelta(o.meta, me) - 31.248984) < 1e-9, 'delta'); ok(X.say(r) === 'rLSn6Z3T…CyGujK sent 31.249 XRP to rEb8TK3g…8DuaLh.', X.say(r));
o.meta.TransactionResult = 'tecPATH_DRY'; r = X.xrpTx(o, me); ok(!r.ok && !r.dir && /did not go through/.test(X.say(r)), 'failed');
ok(X.curName('524C555344000000000000000000000000000000') === 'RLUSD' && X.curName('USD') === 'USD', 'currency'); ok(X.xAmt({ currency: 'USD', issuer: 'r', value: '1.5' }).amt === 1.5, 'token');
r = X.xrpTx({ meta: { TransactionResult: 'tesSUCCESS', AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'AccountRoot', FinalFields: { Account: me, Balance: '900000000' }, PreviousFields: { Balance: '1000000012' } } }] }, tx: { TransactionType: 'OfferCreate', Account: me, Fee: '12' } }, me); ok(r.dir === 'out' && Math.abs(r.amt - 100) < 1e-6 && r.label === 'Trade order', 'trade delta without the fee');
// Hive
const H = (op, id) => [1, { op, trx_id: id || 'd0', timestamp: '2026-12-26T06:22:09', block: 5 }];
r = X.hiveRow(H(['transfer', { to: 'mes', from: 'bob', memo: 'hi', amount: '0.198 HIVE' }]), 'mes', 0.0006); ok(r.dir === 'in' && r.amt === 0.198 && r.other === 'bob' && r.memo === 'hi', 'hive transfer'); ok(X.say(r) === '@bob sent 0.198 HIVE to @mes.', X.say(r));
r = X.hiveRow(H(['curation_reward', { author: 'x', reward: '1000.000000 VESTS', curator: 'mes', permlink: 'p' }], '0'.repeat(40)), 'mes', 0.0006); ok(r.dir === 'in' && Math.abs(r.amt - 0.6) < 1e-9 && r.cur === 'HP' && r.id === '' && r.memo === '@x/p', 'curation in HP');
r = X.hiveRow(H(['claim_reward_balance', { account: 'mes', reward_hive: '0.000 HIVE', reward_hbd: '1.000 HBD', reward_vests: '1000.000000 VESTS' }]), 'mes', 0.0006); ok(r.amt === 1 && r.cur === 'HBD' && /1 HBD \+ 0.6 HP/.test(r.memo), 'claim ' + r.memo);
r = X.hiveRow(H(['vote', { voter: 'mes', author: 'bob', permlink: 'p', weight: 5000 }]), 'mes'); ok(!r.dir && /50%/.test(r.memo), 'vote'); ok(X.hAmt({ amount: '2500', precision: 3, nai: '@@000000013' }).amt === 2.5, 'nai'); ok(Number.isSafeInteger(X.opFilter()[0]), 'filter');
r = X.hiveOp(['account_create', { creator: 'abit', new_account_name: 'q', owner: { weight_threshold: 1 } }], { id: 'a', t: 1 }); ok(r.from === 'abit', 'owner object is not a name');
// Bitcoin
const V = (a, v) => ({ prevout: { scriptpubkey_address: a, value: v } }), O = (a, v) => ({ scriptpubkey_address: a, value: v });
r = X.btcTx({ txid: 'x', fee: 1000, vin: [V('A', 100001000)], vout: [O('B', 60000000), O('A', 40000000)], status: { confirmed: true, block_time: 1, block_height: 9 } }, 'A'); ok(r.dir === 'out' && Math.abs(r.amt - 0.6) < 1e-9 && r.other === 'B', 'btc out without change and fee ' + r.amt);
r = X.btcTx({ txid: 'x', fee: 1000, vin: [V('A', 100001000)], vout: [O('B', 60000000), O('A', 40000000)], status: {} }, 'B'); ok(r.dir === 'in' && r.amt === 0.6 && r.other === 'A' && r.wait, 'btc in'); r = X.btcTx({ txid: 'x', fee: 1000, vin: [V('A', 1001000)], vout: [O('A', 1000000)], status: {} }, 'A'); ok(r.dir === 'self', 'self');
r = X.btcTx({ txid: 'c', vin: [{ is_coinbase: true }], vout: [O('M', 312500000)], status: { confirmed: true, block_height: 9 } }); ok(/miner received 3\.125 BTC/.test(X.say(r)), X.say(r));
// partners, csv
const rows = [{ other: 'a', cur: 'XRP', amt: 5, dir: 'in' }, { other: 'a', cur: 'XRP', amt: 1, dir: 'out' }, { other: 'b', cur: 'XRP', amt: 9, dir: 'out' }, { other: 'c', cur: 'USD', amt: 1, dir: 'in' }]; let p = X.partners(rows, 'XRP'); ok(p.length === 2 && p[0].who === 'b' && p[1].in === 5 && p[1].n === 2, 'partners'); ok(X.mainCur(rows)[0] === 'XRP', 'main currency');
ok(/"'=cmd"/.test(X.csv([{ t: 0, label: 'x', memo: '=cmd', id: '1' }])), 'csv formula guard'); ok(X.usd(0.004) === 'under $0.01' && X.usd(1234.5) === '$1,235' && X.ago(1000, 61000) === '1 minute ago', 'format');
console.log(n - bad + '/' + n + ' passed'); process.exit(bad ? 1 : 0);
