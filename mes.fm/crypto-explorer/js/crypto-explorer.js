/* MESCX: the pure part of the crypto explorer (mes.fm/crypto-explorer). What was typed, and one shape for the history of all
   chains: {chain, id, t (ms), type, label, from, to, amt, cur, dir (in / out / self / ""), other, ok, fee, memo, tag, block}. */
(function (root, factory) { if (typeof module === "object" && module.exports) module.exports = factory(); else root.MESCX = factory(); }(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var B58 = "[1-9A-HJ-NP-Za-km-z]", XEPOCH = 946684800;
	var CH = {
		xrp: { name: "XRP", sym: "XRP", every: "about 4 seconds", block: "ledger", gecko: "ripple" },
		hive: { name: "Hive", sym: "HIVE", every: "3 seconds", block: "block", gecko: "hive" },
		pixa: { name: "Pixa", sym: "PIXA", every: "3 seconds", block: "block", gecko: "" },
		btc: { name: "Bitcoin", sym: "BTC", every: "about 10 minutes", block: "block", gecko: "bitcoin" },
		ltc: { name: "Litecoin", sym: "LTC", every: "about 2.5 minutes", block: "block", gecko: "litecoin" },
		steem: { name: "Steem", sym: "STEEM", every: "3 seconds", block: "block", gecko: "steem" },
		blurt: { name: "Blurt", sym: "BLURT", every: "3 seconds", block: "block", gecko: "blurt" }
	};
	/* fam = which kind of server and row reader: Pixa, Steem and Blurt are built like Hive, Litecoin like Bitcoin. dol = the second coin, pw = staked coins */
	Object.keys(CH).forEach(function (c) { CH[c].fam = c === "xrp" ? "xrp" : c === "btc" || c === "ltc" ? "btc" : "hive"; });
	[["hive", "HBD", "HP", "Hive Power"], ["pixa", "PXS", "PXP", "Pixa Power"], ["steem", "SBD", "SP", "Steem Power"], ["blurt", "", "BP", "Blurt Power"]].forEach(function (x) { var C = CH[x[0]]; C.dol = x[1]; C.pw = x[2]; C.power = x[3]; });
	function fam(c) { return (CH[c] || {}).fam || ""; }
	var NAMED = ["hive", "pixa", "steem", "blurt"];
	/* about how many blocks a chain has now: [height, seconds per block] on 2026-12-27 06:36:51 UTC. Only used to skip chains that cannot have a number yet */
	var T0 = 1798353411, TIP = { btc: [981799, 600], xrp: [109267636, 3.9], hive: [112883108, 3], ltc: [3237066, 150], pixa: [3271530, 3], steem: [112543853, 3], blurt: [66540390, 3] };
	function haveBlock(n, now) { var t = (now || Date.now()) / 1000 - T0; return Object.keys(TIP).filter(function (c) { return n <= (TIP[c][0] + t / TIP[c][1]) * 1.001; }); }
	var re = {
		xrp: new RegExp("^r" + B58 + "{24,34}$"),
		btc: new RegExp("^([13]" + B58 + "{25,34}|bc1[02-9ac-hj-np-z]{11,71})$"),
		ltc: new RegExp("^([LM3]" + B58 + "{25,34}|ltc1[02-9ac-hj-np-z]{11,71})$"),
		hive: /^(?=.{3,16}$)[a-z][a-z0-9-]*[a-z0-9](\.[a-z][a-z0-9-]*[a-z0-9])*$/
	};
	/* a key or recovery words must never be looked up (or land in the address bar) */
	function secret(q) {
		q = String(q || "").trim();
		if (new RegExp("^s(Ed)?" + B58 + "{27,30}$").test(q)) return "an XRP secret (family seed)";
		if (new RegExp("^5[HJK]" + B58 + "{49}$").test(q)) return "a private key";
		if (new RegExp("^[KL]" + B58 + "{51}$").test(q)) return "a Bitcoin private key";
		if (new RegExp("^P5" + B58 + "{49,51}$").test(q)) return "a Hive, Pixa, Steem or Blurt master password";
		if (new RegExp("^(T" + B58 + "{51}|6" + B58 + "{50})$").test(q)) return "a Litecoin private key";
		if (/^([xyz]prv|Ltpv|Mtpv)/i.test(q)) return "a wallet's master key";
		var w = q.toLowerCase().split(/\s+/); if (w.length >= 12 && w.every(function (x) { return /^[a-z]{3,8}$/.test(x); })) return "recovery words";
		return "";
	}
	/* -> {kind: acct / tx / block, q, chains: [...]} or {err} or {secret}. `hint` = the chain picked by hand ("" = any) */
	function detect(raw, hint) {
		var q = String(raw || "").trim(); if (!q) return { err: "Type an address, an account name, a transaction or a block number." };
		var sec = secret(q); if (sec) return { secret: sec };
		var m = q.match(/^https?:\/\/[^\s]+$/i);
		if (m) { var parts = q.split(/[?#]/)[0].split("/").filter(Boolean).slice(2), last = parts[parts.length - 1] || ""; q = decodeURIComponent(last); if (!q) return { err: "There is no address or transaction in that link." }; }
		var num = q.replace(/[,\s#]/g, "");
		if (/^\d{1,10}$/.test(num)) {
			num = +num; if (hint) return { kind: "block", q: num, chains: [hint] };
			var hb = haveBlock(num); return hb.length ? { kind: "block", q: num, chains: hb } : { err: "No chain here has that many blocks yet." };
		}
		if (/^[0-9a-f]{40}$/i.test(q)) return { kind: "tx", q: q.toLowerCase(), chains: fam(hint) === "hive" ? [hint] : NAMED };
		if (/^0{8}[0-9a-f]{56}$/i.test(q)) return { kind: "block", q: q.toLowerCase(), chains: ["btc"] };
		if (/^[0-9a-f]{64}$/i.test(q)) return { kind: "tx", q: q, chains: hint && fam(hint) !== "hive" ? [hint] : /[a-f]/.test(q) ? ["btc", "ltc", "xrp"] : ["xrp", "btc", "ltc"] };
		if (/^0x[0-9a-f]{40,64}$/i.test(q)) return { err: "That is an Ethereum style address. This explorer reads XRP, Bitcoin, Litecoin, Hive, Pixa, Steem and Blurt." };
		if (q.charAt(0) === "@") { q = q.slice(1).toLowerCase(); return re.hive.test(q) ? { kind: "acct", q: q, chains: fam(hint) === "hive" ? [hint] : NAMED } : { err: "Account names have 3 to 16 letters, digits, dots or dashes." }; }
		if (re.xrp.test(q)) return { kind: "acct", q: q, chains: ["xrp"] };
		if (/^(bc1|ltc1)/i.test(q)) q = q.toLowerCase();
		if (re.ltc.test(q) && (hint === "ltc" || q.charAt(0) !== "3")) return { kind: "acct", q: q, chains: ["ltc"] };
		if (re.btc.test(q)) return { kind: "acct", q: q, chains: ["btc"] };
		if (re.hive.test(q.toLowerCase()) && (!hint || fam(hint) === "hive")) return { kind: "acct", q: q.toLowerCase(), chains: hint ? [hint] : NAMED };
		return { err: "That does not look like an XRP, Bitcoin or Litecoin address, an account name, a transaction or a block number. Check for a missing letter." };
	}

	/* ---------- numbers ---------- */
	function num(n, max) {
		if (n == null || !isFinite(n)) return "?";
		var a = Math.abs(n), d = max != null ? max : a >= 1000 ? 2 : a >= 1 ? 4 : 8;
		return n.toLocaleString("en-US", { maximumFractionDigits: d });
	}
	function usd(n) { if (n == null || !isFinite(n)) return ""; var a = Math.abs(n); return a > 0 && a < 0.01 ? "under $0.01" : "$" + n.toLocaleString("en-US", { minimumFractionDigits: a >= 1000 ? 0 : 2, maximumFractionDigits: a >= 1000 ? 0 : 2 }); }
	function short(s) { s = String(s || ""); return s.length > 18 ? s.slice(0, 8) + "…" + s.slice(-6) : s; }
	function ago(t, now) {
		var s = Math.max(0, Math.round(((now || Date.now()) - t) / 1000)); if (!t) return "";
		var u = [[31557600, "year"], [2629800, "month"], [86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]];
		for (var i = 0; i < u.length; i++) if (s >= u[i][0]) { var n = Math.floor(s / u[i][0]); return n + " " + u[i][1] + (n === 1 ? "" : "s") + " ago"; }
		return "just now";
	}

	/* ---------- XRP ---------- */
	function hexText(h) { var s = ""; for (var i = 0; i + 1 < h.length; i += 2) { var c = parseInt(h.substr(i, 2), 16); if (c) s += String.fromCharCode(c); } return s; }
	function utf(h) { try { return decodeURIComponent(String(h).replace(/../g, "%$&")); } catch (e) { return hexText(String(h)); } }
	function curName(c) { if (/^[0-9A-F]{40}$/i.test(c)) { if (/^03/.test(c)) return "Pool share"; var t = hexText(c); return /^[\x20-\x7e]+$/.test(t) ? t.trim() : c.slice(0, 6) + "…"; } return c; }
	function xAmt(a) {
		if (a == null || a === "unavailable") return null;
		if (typeof a === "string" || typeof a === "number") return { amt: +a / 1e6, cur: "XRP" };
		if (a.mpt_issuance_id) return { amt: +a.value, cur: "Token" };
		return { amt: +a.value, cur: curName(a.currency), issuer: a.issuer };
	}
	var XT = { Payment: "Payment", OfferCreate: "Trade order", OfferCancel: "Order cancelled", TrustSet: "Token allowed (trust line)", AccountSet: "Settings changed", AccountDelete: "Account closed", SetRegularKey: "Signing key changed", SignerListSet: "Signers changed",
		EscrowCreate: "Locked in escrow", EscrowFinish: "Escrow released", EscrowCancel: "Escrow returned", CheckCreate: "Check written", CheckCash: "Check cashed", CheckCancel: "Check cancelled", TicketCreate: "Tickets made", DepositPreauth: "Sender allowed",
		NFTokenMint: "NFT made", NFTokenBurn: "NFT destroyed", NFTokenCreateOffer: "NFT offer", NFTokenAcceptOffer: "NFT sold or moved", NFTokenCancelOffer: "NFT offer cancelled",
		AMMCreate: "Pool started", AMMDeposit: "Added to a pool", AMMWithdraw: "Taken from a pool", AMMVote: "Pool fee vote", AMMBid: "Pool auction bid", AMMDelete: "Pool closed", Clawback: "Token taken back", OracleSet: "Price feed", Batch: "Several in one",
		PaymentChannelCreate: "Payment channel opened", PaymentChannelFund: "Payment channel topped up", PaymentChannelClaim: "Payment channel claim" };
	function words(s) { return String(s || "").replace(/_operation$/, "").replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^./, function (c) { return c.toUpperCase(); }); }
	/* how much XRP an account gained or lost in a transaction */
	function xDelta(meta, acct) {
		var d = 0; ((meta || {}).AffectedNodes || []).forEach(function (n) {
			var x = n.ModifiedNode || n.CreatedNode || n.DeletedNode, f = x && (x.FinalFields || x.NewFields); if (!x || x.LedgerEntryType !== "AccountRoot" || !f || f.Account !== acct) return;
			if (n.CreatedNode) d += +f.Balance / 1e6; else if (x.PreviousFields && x.PreviousFields.Balance != null) d += (+f.Balance - +x.PreviousFields.Balance) / 1e6;
		}); return d;
	}
	function dirOf(r, me) { if (!me) return r; r.dir = r.from === me && r.to === me ? "self" : r.to === me ? "in" : r.from === me ? "out" : ""; r.other = r.dir === "in" ? r.from : r.dir === "out" ? r.to : ""; return r; }
	function xrpTx(o, me) {
		var tx = o.tx || o.tx_json || o, meta = o.meta || o.metaData || {}, t = tx.TransactionType;
		var r = { chain: "xrp", id: tx.hash || o.hash, t: tx.date != null ? (tx.date + XEPOCH) * 1000 : o.close_time_iso ? Date.parse(o.close_time_iso) : 0, type: t, label: XT[t] || words(t), from: tx.Account, to: tx.Destination || "", amt: null, cur: "XRP", dir: "", other: "",
			ok: meta.TransactionResult == null || meta.TransactionResult === "tesSUCCESS", why: meta.TransactionResult || "", fee: +tx.Fee / 1e6, feeCur: "XRP", tag: tx.DestinationTag, block: tx.ledger_index || o.ledger_index };
		var a = xAmt(meta.delivered_amount) || (t === "Payment" || t === "EscrowCreate" || t === "CheckCreate" ? xAmt(tx.Amount || tx.DeliverMax) : null);
		if (a) { r.amt = a.amt; r.cur = a.cur; r.issuer = a.issuer; }
		if (tx.Memos) r.memo = tx.Memos.map(function (m) { m = m.Memo || {}; return m.MemoData ? utf(m.MemoData) : ""; }).filter(Boolean).join(" · ");
		dirOf(r, me);
		if (me && !a) { var d = xDelta(meta, me); if (tx.Account === me) d += r.fee; if (Math.abs(d) > 1e-6) { r.amt = Math.abs(d); r.dir = d > 0 ? "in" : "out"; } else r.dir = ""; }
		if (!r.ok) { r.dir = ""; }
		return r;
	}

	/* ---------- Hive, and Pixa / Steem / Blurt, which grew out of the same program ---------- */
	/* MONEY = operation numbers for servers that can filter (Hive, Pixa); MONEYN = the same by name for those that cannot (Steem, Blurt) */
	var MONEY = [2, 3, 4, 27, 32, 33, 39, 49], PIXAMORE = [37, 66, 93, 94], MONEYN = /^(transfer|transfer_to_vesting|withdraw_vesting|escrow_transfer|transfer_to_savings|transfer_from_savings|claim_reward_balance|fill_vesting_withdraw|fill_order|proposal_pay)$/, HT = {
		nft: "NFT action", nft_sold: "NFT sold", nft_royalty: "NFT royalty", dhf_funding: "Fund topped up", account_created: "Account made", witness_update: "Witness settings", account_witness_proxy: "Voting proxy set", change_recovery_account: "Recovery account changed", transfer: "Transfer", transfer_to_vesting: "Power up", withdraw_vesting: "Power down started", transfer_to_savings: "To savings", transfer_from_savings: "From savings", claim_reward_balance: "Rewards claimed", recurrent_transfer: "Repeating transfer",
		vote: "Vote", comment: "Post or comment", custom_json: "App action", curation_reward: "Curation reward", author_reward: "Author reward", comment_reward: "Post payout", comment_benefactor_reward: "Beneficiary reward", producer_reward: "Block reward", fill_vesting_withdraw: "Power down payment", interest: "Interest",
		delegate_vesting_shares: "Delegation", fill_order: "Trade", limit_order_create: "Trade order", limit_order_cancel: "Order cancelled", limit_order_create2: "Trade order", account_update: "Account changed", account_update2: "Profile changed", account_witness_vote: "Witness vote", convert: "Conversion", fill_transfer_from_savings: "Savings arrived", fill_recurrent_transfer: "Repeating transfer paid", effective_comment_vote: "Vote counted", account_create: "Account made", create_claimed_account: "Account made", claim_account: "Account ticket claimed", feed_publish: "Price feed", return_vesting_delegation: "Delegation returned", update_proposal_votes: "Proposal vote", delete_comment: "Post deleted", comment_options: "Post options", effective_comment_payout: "Post payout", proposal_pay: "Proposal paid", comment_payout_update: "Post payout" };
	function opFilter(ids) { var lo = 0, hi = 0; (ids || MONEY).forEach(function (i) { if (i < 53) lo += Math.pow(2, i); else hi += Math.pow(2, i - 64); }); return [lo, hi]; }
	function hAmt0(s, c) {
		if (s == null) return null; if (typeof s === "object" && s.nai) { var C = { "@@000000021": c ? CH[c].sym : "HIVE", "@@000000013": c ? CH[c].dol : "HBD", "@@000000037": "VESTS" }; return { amt: +s.amount / Math.pow(10, s.precision), cur: C[s.nai] || "" }; }
		var m = String(s).match(/^([\d.]+)\s+(\w+)$/); return m ? { amt: +m[1], cur: m[2] } : null;
	}
	function spell(v, a) { for (var i = 0; i < a.length; i++) if (v[a[i]] != null) return v[a[i]]; return null; }
	function hiveOp(op, ctx, me) {
		var c = ctx.c || "hive", PW = CH[c].pw, hAmt = function (s) { return hAmt0(s, c); }, t = String(op[0] || op.type || "").replace(/_operation$/, ""), v = op[1] || op.value || {}, hp = ctx.hp || 0;
		var r = { chain: c, id: /^0*$/.test(ctx.id || "") ? "" : ctx.id, t: ctx.t, type: t, label: HT[t] || words(t), from: v.from || v.voter || v.delegator || v.author || v.account || v.creator || v.seller || v.payer || (typeof v.owner === "string" ? v.owner : "") || v.curator || v.producer || (v.required_posting_auths || [])[0] || (v.required_auths || [])[0] || "", to: v.to || v.delegatee || v.to_account || v.receiver || v.buyer || "", amt: null, cur: "", dir: "", other: "", ok: true, fee: 0, memo: v.memo || "", block: ctx.block };
		var a = hAmt(v.amount) || hAmt(v.reward) || hAmt(v.vesting_shares) || hAmt(v.deposited) || hAmt(v.interest) || hAmt(v.vesting_payout) || hAmt(v.current_pays) || hAmt(v.payment) || hAmt(v.price) || hAmt(v.additional_funds);
		var several = function (L) { L = L.map(hAmt).filter(function (x) { return x && x.amt > 0; }).map(function (x) { return x.cur === "VESTS" && hp ? { amt: x.amt * hp, cur: PW } : x; }); return { a: L[0], t: L.length > 1 ? L.map(function (x) { return num(x.amt, 3) + " " + x.cur; }).join(" + ") : "" }; }, pay = null;
		if (/^(author|comment_benefactor)_reward$/.test(t)) { pay = several([spell(v, ["hive_payout", "pixa_payout", "steem_payout", "blurt_payout"]), spell(v, ["hbd_payout", "pxs_payout", "sbd_payout"]), v.vesting_payout]); if (pay.a) a = pay.a; }
		if (t === "vote") { r.to = v.author || ""; r.from = v.voter; r.memo = "@" + v.author + "/" + v.permlink + " (" + v.weight / 100 + "%)"; a = null; }
		else if (t === "comment") { r.from = v.author; r.to = v.parent_author || ""; r.memo = (v.title ? v.title : v.parent_author ? "Reply to @" + v.parent_author : "") || v.permlink; a = null; }
		else if (t === "custom_json") { r.memo = v.id || ""; a = null; }
		else if (t === "nft") { var na = (v.action || [])[1] || {}; r.from = v.account || ""; r.to = na.to || ""; r.memo = na.permlink ? "@" + na.author + "/" + na.permlink + (na.edition ? ", copy " + na.edition : "") : ""; a = hAmt(na.price); }
		else if (t === "transfer_to_vesting" && !r.to) r.to = r.from;
		if (a && a.cur === "VESTS") a = hp ? { amt: a.amt * hp, cur: PW } : a;
		if (a) { r.amt = a.amt; r.cur = a.cur; }
		if (t === "claim_reward_balance") { var L = several([spell(v, ["reward_hive", "reward_pixa", "reward_steem", "reward_blurt"]), spell(v, ["reward_hbd", "reward_pxs", "reward_sbd"]), v.reward_vests]); r.from = v.account; r.to = ""; if (L.a) { r.amt = L.a.amt; r.cur = L.a.cur; } r.memo = L.t; if (me && v.account === me) { r.dir = "in"; return r; } }
		else if (/_reward$|^interest$|^fill_vesting_withdraw$/.test(t)) { r.from = v.from_account || v.author || v.comment_author || v.curator || v.producer || v.benefactor || v.owner || ""; r.to = v.to_account || v.curator || v.benefactor || v.producer || v.owner || v.author || ""; if (v.permlink || v.comment_permlink) r.memo = "@" + (v.author || v.comment_author) + "/" + (v.permlink || v.comment_permlink) + (pay && pay.t ? " (" + pay.t + ")" : ""); if (me && r.to === me) { r.dir = "in"; r.other = ""; return r; } }
		dirOf(r, me); if (r.amt == null || t === "withdraw_vesting" || t === "limit_order_create") r.dir = "";
		return r;
	}
	function hiveRow(h, me, hp, c) { var x = h[1]; return hiveOp(x.op, { id: x.trx_id, t: Date.parse(x.timestamp + "Z"), block: x.block, hp: hp, c: c }, me); }

	/* ---------- Bitcoin and Litecoin ---------- */
	function btcTx(tx, me, c) {
		c = c || "btc";
		var ins = {}, outs = {}, inn = 0, out = 0, cb = false;
		(tx.vin || []).forEach(function (v) { if (v.is_coinbase || !v.prevout) { cb = true; return; } var a = v.prevout.scriptpubkey_address || "?"; ins[a] = (ins[a] || 0) + v.prevout.value; inn += v.prevout.value; });
		(tx.vout || []).forEach(function (v) { var a = v.scriptpubkey_address || (v.scriptpubkey_type === "op_return" ? "" : "?"); if (a) outs[a] = (outs[a] || 0) + v.value; out += v.value; });
		var st = tx.status || {}, r = { chain: c, id: tx.txid, t: st.block_time ? st.block_time * 1000 : 0, type: cb ? "coinbase" : "payment", label: cb ? "New coins for the miner" : "Payment", from: Object.keys(ins)[0] || "", to: "", amt: out / 1e8, cur: CH[c].sym, dir: "", other: "", ok: true, wait: !st.confirmed, fee: (tx.fee || 0) / 1e8, feeCur: CH[c].sym, block: st.block_height, ins: ins, outs: outs };
		function big(o, skip) { return Object.keys(o).filter(function (k) { return k !== "?" && !skip[k]; }).sort(function (a, b) { return o[b] - o[a]; })[0] || ""; }
		r.to = big(outs, ins) || big(outs, {});
		if (me) { var d = (outs[me] || 0) - (ins[me] || 0); r.dir = d >= 0 ? "in" : "out"; r.other = d >= 0 ? big(ins, {}) : big(outs, ins);
			r.amt = Math.abs(d < 0 && inn === ins[me] ? d + (tx.fee || 0) : d) / 1e8; if (d < 0 && !r.other) { r.dir = "self"; } r.from = d >= 0 ? r.other : me; r.to = d >= 0 ? me : r.other; }
		return r;
	}

	/* the biggest partners of an account in the rows on show: [{who, in, out, n}] for one currency */
	function partners(rows, cur, max) {
		var m = {}; rows.forEach(function (r) { if (!r.other || r.cur !== cur || !r.amt || (r.dir !== "in" && r.dir !== "out")) return; var p = m[r.other] || (m[r.other] = { who: r.other, in: 0, out: 0, n: 0 }); p[r.dir] += r.amt; p.n++; });
		return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.in + b.out - a.in - a.out; }).slice(0, max || 10);
	}
	function mainCur(rows) { var c = {}; rows.forEach(function (r) { if (r.other && r.amt && (r.dir === "in" || r.dir === "out")) c[r.cur] = (c[r.cur] || 0) + 1; }); return Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }); }
	/* one plain sentence for a transaction */
	function say(r) {
		var who = function (a) { return a ? (fam(r.chain) === "hive" ? "@" + a : short(a)) : "somebody"; }, amt = r.amt != null ? num(r.amt) + " " + r.cur : "";
		if (!r.ok) return "This " + r.label.toLowerCase() + " by " + who(r.from) + " did not go through" + (r.why ? " (" + r.why + ")" : "") + ". Only the fee was paid.";
		if (r.type === "coinbase") return "A miner received " + amt + " for making block " + num(r.block, 0) + ".";
		if (r.amt != null && r.to && r.to !== r.from && /^(Payment|payment|transfer|recurrent_transfer|transfer_to_savings)$/.test(r.type)) return who(r.from) + " sent " + amt + " to " + who(r.to) + ".";
		return r.label + (r.from ? " by " + who(r.from) : "") + (r.to && r.to !== r.from ? " to " + who(r.to) : "") + (amt ? ": " + amt : "") + ".";
	}
	function csv(rows) { var q = function (s) { s = s == null ? "" : String(s); if (/^[=+@\-]/.test(s) && !/^-?[\d.]+$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
		return ["Time (UTC),Type,Direction,Amount,Currency,From,To,Memo,Block,Transaction"].concat(rows.map(function (r) { return [r.t ? new Date(r.t).toISOString().slice(0, 19).replace("T", " ") : "waiting", r.label, r.dir, r.amt == null ? "" : r.amt, r.amt == null ? "" : r.cur, r.from, r.to, r.memo || "", r.block || "", r.id].map(q).join(","); })).join("\r\n"); }
	return { CH: CH, fam: fam, NAMED: NAMED, MONEY: MONEY, PIXAMORE: PIXAMORE, MONEYN: MONEYN, haveBlock: haveBlock, detect: detect, secret: secret, num: num, usd: usd, short: short, ago: ago, xrpTx: xrpTx, xDelta: xDelta, xAmt: xAmt, curName: curName, utf: utf, hiveOp: hiveOp, hiveRow: hiveRow, hAmt: hAmt0, opFilter: opFilter, btcTx: btcTx, partners: partners, mainCur: mainCur, say: say, csv: csv, XEPOCH: XEPOCH };
}));

(function () {
	"use strict";
	var X = MESCX, $ = function (id) { return document.getElementById(id); }, out = $("cx-out"), PER = 25;
	var FLAT = "", S = { pick: "", cur: null, rows: [], more: null, busy: 0, price: {}, hps: {}, stars: [], all: false, mapCur: "" };
	try { S.stars = JSON.parse(localStorage.getItem("mes-crypto-explorer:stars") || "[]").filter(function (s) { return s && X.CH[s.c] && s.q; }).slice(0, 30); } catch (e) {}
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	var tt; function toast(t) { var e = $("cx-toast"); e.textContent = t; e.classList.add("is-on"); clearTimeout(tt); tt = setTimeout(function () { e.classList.remove("is-on"); }, 2600); }

	/* ---------- asking the public servers (next one when one fails) ---------- */
	function get(url, body, ms) {
		var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 15000);
		return fetch(url, { method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, signal: c.signal, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
			if (r.status === 404 || r.status === 400) return r.text().then(function (x) { var e = new Error("notfound"); e.nf = true; e.body = x; throw e; });
			if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }).then(function (x) { clearTimeout(t); try { return JSON.parse(x); } catch (e) { return x; } }, function (e) { clearTimeout(t); throw e; });
	}
	function first(list, fn) { var i = 0; function go() { return fn(list[i]).catch(function (e) { if (e.nf || ++i >= list.length) throw e; return go(); }); } return go(); }
	function nf() { var e = new Error("notfound"); e.nf = true; return e; }
	var XN = ["https://xrplcluster.com/", "https://s2.ripple.com:51234/", "https://s1.ripple.com:51234/"], HN = ["https://api.hive.blog", "https://api.deathwing.me", "https://hive-api.arcange.eu"], BN = ["https://mempool.space/api", "https://blockstream.info/api"];
	function xrp(method, p) { return first(XN, function (u) { return get(u, { method: method, params: [p] }).then(function (j) { var r = j.result || {}; if (r.error) { if (/NotFound|notFound|Malformed|invalidParams|notImpl/i.test(r.error)) throw nf(); throw new Error(r.error_message || r.error); } return r; }); }); }
	HN = { hive: HN, pixa: ["https://api.pixagram.com", "https://merlion.surf", "https://pixa-dubai.xyz", "https://boitata.quest"], steem: ["https://api.steemit.com", "https://api.justyy.com", "https://api.steem.fans"], blurt: ["https://blurt-rpc.saboin.com", "https://rpc.drakernoise.com"] };
	BN = { btc: BN, ltc: ["https://litecoinspace.org/api"] };
	function hive(c, m, p) { return first(HN[c], function (u) { return get(u, { jsonrpc: "2.0", method: "condenser_api." + m, params: p, id: 1 }).then(function (j) { if (j.error) { if (/Unknown Transaction|missing|Invalid|does not exist/i.test(j.error.message || "")) throw nf(); var e = new Error(j.error.message || "Server error"), go = String(j.error.message || "").match(/set start=(\d+)/); if (go) { e.nf = true; e.go = +go[1]; } throw e; } return j.result; }); }); }
	function btc(c, path) { return first(BN[c], function (u) { return get(u + path); }); }

	function prices() { return get("https://api.coingecko.com/api/v3/simple/price?ids=ripple,hive,bitcoin,hive_dollar,litecoin,steem,steem-dollars,blurt&vs_currencies=usd&include_24hr_change=true").then(function (j) {
		S.price = { XRP: j.ripple, HIVE: j.hive, HP: j.hive, BTC: j.bitcoin, HBD: j.hive_dollar, LTC: j.litecoin, STEEM: j.steem, SP: j.steem, SBD: j["steem-dollars"], BLURT: j.blurt, BP: j.blurt }; paintLanes(); if (S.cur && S.cur.repaint) S.cur.repaint(); }).catch(function () {}); }
	function worth(n, c, tokenIssuer) { var p = S.price[c]; return p && p.usd && !tokenIssuer && n != null ? X.usd(n * p.usd) : ""; }

	/* ---------- the search ---------- */
	function paintPick() { $("cx-pick").innerHTML = [["", "Any chain"]].concat(Object.keys(X.CH).map(function (c) { return [c, X.CH[c].name]; })).map(function (p) { return '<button type="button" class="cx-chip" data-pick="' + p[0] + '" aria-pressed="' + (S.pick === p[0]) + '">' + p[1] + "</button>"; }).join(""); }
	var EX = [{ c: "hive", q: "mes", n: "@mes (Hive)" }, { c: "pixa", q: "mes", n: "@mes (Pixa)" }, { c: "pixa", q: "pixa.omnibus", n: "Pixa's community fund" }, { c: "xrp", q: "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh", n: "A busy XRP account" }, { c: "btc", q: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", n: "Bitcoin's first address" }, { c: "btc", q: 0, k: "block", n: "Bitcoin's first block" }];
	function paintChips() {
		var h = S.stars.map(function (s, i) { return '<button type="button" class="cx-chip" data-star="' + i + '" title="' + esc(s.q) + '">★ ' + esc(s.n || (X.fam(s.c) === "hive" ? "@" + s.q + (s.c === "hive" ? "" : " (" + X.CH[s.c].name + ")") : X.short(s.q))) + "</button>"; }).join("");
		$("cx-chips").innerHTML = h || "<span>Try:</span>" + EX.map(function (s, i) { return '<button type="button" class="cx-chip" data-ex="' + i + '">' + esc(s.n) + "</button>"; }).join("");
	}
	function look(raw, hint, kind) {
		var d = kind ? { kind: kind, q: raw, chains: [hint] } : X.detect(raw, hint == null ? S.pick : hint);
		if (d.secret) { $("cx-in").value = ""; show('<div class="cx-warn is-bad"><b>Stop: that looks like ' + esc(d.secret) + ".</b> It was not looked up and nothing was sent. Whoever has it can take everything in that wallet, so never paste it into a website. To see a balance you only need the public address or name.</div>"); return; }
		if (d.err) { show('<div class="cx-warn">' + esc(d.err) + "</div>"); return; }
		open(d, 0);
	}
	function show(html) { S.cur = null; out.hidden = false; out.innerHTML = '<div class="cx-top"><h2 class="cx-h">Look up</h2></div>' + html; }
	function open(d, i, fromHash) {
		var c = d.chains[i], my = ++S.busy; S.cur = { d: d, i: i, c: c, kind: d.kind, q: d.q }; S.rows = []; S.more = null; S.all = false; S.mapCur = "";
		if (!fromHash) { var h = "#" + c + "/" + d.kind + "/" + encodeURIComponent(d.q); if (location.hash !== h) history.pushState(null, "", location.pathname + location.search + h); }
		$("cx-in").value = X.fam(c) === "hive" && d.kind === "acct" ? "@" + d.q : d.q;
		out.hidden = false; out.innerHTML = '<div class="cx-top"><h2 class="cx-h"><span class="cx-spin"></span>Asking the ' + X.CH[c].name + " network…</h2></div>";
		if (!fromHash || fromHash === 2) out.scrollIntoView({ block: "start", behavior: "auto" });
		({ acct: acct, tx: txn, block: block })[d.kind](c, d.q, my).catch(function (e) {
			if (my !== S.busy) return;
			if (e.nf && d.chains[i + 1]) { open(d, i + 1, fromHash || 1); history.replaceState(null, "", location.pathname + location.search + "#" + d.chains[i + 1] + "/" + d.kind + "/" + encodeURIComponent(d.q)); return; }
			var what = { acct: "account", tx: "transaction", block: "block" }[d.kind];
			show('<div class="cx-warn">' + (e.nf ? "<b>Nothing found.</b> There is no such " + what + " on " + d.chains.map(function (x) { return X.CH[x].name; }).join(" or ") + (d.kind === "acct" && c === "xrp" ? ". A new XRP address appears only after its first deposit." : d.kind === "tx" ? ". A payment sent a moment ago can take a little while to appear." : ".") : "<b>The " + X.CH[c].name + " servers did not answer.</b> They are public and free, so they are busy sometimes.") + '</div><button type="button" class="tu-btn" data-act="again">Try again</button>'); S.cur = { d: d, i: 0, c: d.chains[0], kind: d.kind, q: d.q };
		});
	}
	function live(my) { return my === S.busy; }

	/* ---------- an account ---------- */
	function tile(l, v, u) { return '<div class="cx-tile"><small>' + l + "</small><b>" + v + "</b>" + (u ? "<small>" + u + "</small>" : "") + "</div>"; }
	function acct(c, q, my) {
		return ({ xrp: aXrp, hive: aHive, btc: aBtc })[X.fam(c)](q, c).then(function (a) { if (!live(my)) return; S.cur.a = a; S.cur.repaint = paintAcct; paintAcct(); return more(my); });
	}
	function aXrp(q) {
		return Promise.all([xrp("account_info", { account: q, ledger_index: "validated" }), xrp("account_lines", { account: q, ledger_index: "validated", limit: 200 }).catch(function () { return { lines: [] }; }), xrp("server_info", {}).catch(function () { return null; })]).then(function (r) {
			var a = r[0].account_data, vl = r[2] && r[2].info && r[2].info.validated_ledger, base = vl ? vl.reserve_base_xrp : 1, inc = vl ? vl.reserve_inc_xrp : 0.2, bal = +a.Balance / 1e6, res = base + inc * a.OwnerCount, fl = r[0].account_flags || {};
			var tk = r[1].lines.filter(function (l) { return +l.balance > 0; }).sort(function (x, y) { return y.balance - x.balance; });
			return { bal: bal, cur: "XRP", tiles: function () { return [tile("Free to spend", X.num(Math.max(0, bal - res), 2) + " XRP"), tile("Locked as reserve", X.num(res, 2) + " XRP", "The network keeps this while the account exists"), tile("Tokens held", String(tk.length)), tile("Transactions sent", fl.disableMasterKey ? "Signed by another key" : a.Sequence > 5e6 ? "New style account" : X.num(a.Sequence, 0))]; },
				notes: [a.Domain ? "This account says it belongs to <b>" + esc(X.utf(a.Domain)) + "</b>. Anybody can write that, so check it on that website." : "", fl.requireDestinationTag ? "<b>Payments to it need a destination tag</b> (usual for exchanges). Without the right tag the money is not credited to you." : "", fl.globalFreeze ? "The tokens of this issuer are frozen." : ""].filter(Boolean),
				tokens: tk.map(function (l) { return { n: X.curName(l.currency), v: +l.balance, by: l.account }; }) };
		});
	}
	/* the Hive family. n(a, "x_balance") reads the coin fields under each chain's own spelling */
	function power(c, g) { var k = Object.keys(g).filter(function (x) { return /^total_vesting_fund_/.test(x); })[0]; return (S.hps[c] = parseFloat(g[k]) / parseFloat(g.total_vesting_shares)); }
	function props(c) { return hive(c, "get_dynamic_global_properties", []).then(function (g) { power(c, g); return g; }); }
	var POSTS = { hive: ["https://peakd.com/@", "PeakD"], pixa: ["https://pixagram.com/@", "Pixagram"], steem: ["https://steemit.com/@", "Steemit"], blurt: ["https://blurt.blog/@", "Blurt"] };
	function aHive(q, c) {
		var C = X.CH[c];
		return Promise.all([hive(c, "get_accounts", [[q]]), props(c)]).then(function (r) {
			var a = r[0][0]; if (!a) throw nf(); var hp = S.hps[c], k = C.dol.toLowerCase();
			var n = function (v) { return parseFloat(v) || 0; }, own = n(a.vesting_shares) * hp, rec = n(a.received_vesting_shares) * hp, giv = n(a.delegated_vesting_shares) * hp, dol = k ? n(a[k + "_balance"]) : 0, sdol = k ? n(a["savings_" + k + "_balance"]) : 0;
			return { bal: n(a.balance), cur: C.sym, total: function () { var p = S.price[C.sym], h = S.price[C.dol]; return p && p.usd ? X.usd((n(a.balance) + n(a.savings_balance) + own) * p.usd + (dol + sdol) * (h && h.usd || (c === "hive" ? 1 : 0))) : ""; },
				tiles: function () { return [k ? tile(C.dol, X.num(dol, 3), worth(dol, C.dol)) : "", tile(C.power + " (own)", X.num(own, 0) + " " + C.pw, worth(own, C.pw)), tile("Savings", X.num(n(a.savings_balance), 3) + " " + C.sym, k ? X.num(sdol, 3) + " " + C.dol : ""), tile("Lent to others / from others", X.num(giv, 0) + " / " + X.num(rec, 0) + " " + C.pw), tile("Account since", new Date(a.created + "Z").toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })), tile("Posts and comments", X.num(a.post_count, 0))]; },
				notes: [n(a.vesting_withdraw_rate) > 0 && Date.parse(a.next_vesting_withdrawal + "Z") > Date.now() ? "A power down is running: about " + X.num(n(a.vesting_withdraw_rate) * hp, 0) + " " + C.sym + " a week." : ""].filter(Boolean),
				links: (c === "pixa" ? "CoinGecko lists no price for PIXA, so no dollar amounts are shown · " : "") + (c === "hive" ? '<a href="/hive-security?a=' + encodeURIComponent(q) + '">Who can sign for it?</a> · ' : "") + '<a href="' + POSTS[c][0] + encodeURIComponent(q) + '" target="_blank" rel="noopener">Posts on ' + POSTS[c][1] + '</a><br>Same name on: ' + X.NAMED.filter(function (x) { return x !== c; }).map(function (x) { return link(x, "acct", q, X.CH[x].name); }).join(" · ") + " (it can belong to somebody else there)" };
		});
	}
	function aBtc(q, c) {
		var B = " " + X.CH[c].sym;
		return btc(c, "/address/" + q).then(function (j) { var s = j.chain_stats, m = j.mempool_stats, bal = (s.funded_txo_sum - s.spent_txo_sum) / 1e8, w = (m.funded_txo_sum - m.spent_txo_sum) / 1e8;
			return { bal: bal, cur: X.CH[c].sym, tiles: function () { return [tile("Received in all", X.num(s.funded_txo_sum / 1e8, 8) + B), tile("Sent in all", X.num(s.spent_txo_sum / 1e8, 8) + B, "Includes change it paid back to itself"), tile("Transactions", X.num(s.tx_count, 0)), tile("Waiting now", m.tx_count ? (w > 0 ? "+" : "") + X.num(w, 8) + B : "nothing")]; }, notes: [], count: s.tx_count }; });
	}
	/* one page of a Hive-family history -> {rows, next}. Hive and Pixa filter on the server and may answer "nothing in 2000 entries, go on from N";
	   Steem and Blurt cannot filter, so their pages are filtered here. Goes on by itself for a few pages when too little comes back. */
	function hist(c, q, m, left, got) {
		var srv = c === "hive" || c === "pixa", per = srv ? 50 : 100, f = S.all || !srv ? [] : X.opFilter(c === "pixa" ? X.MONEY.concat(X.PIXAMORE) : X.MONEY);
		return hive(c, "get_account_history", [q, m == null ? -1 : m, m != null ? Math.min(per, m + 1) : per].concat(f)).then(function (r) {
			r.sort(function (a, b) { return b[0] - a[0]; }); var low = r.length ? r[r.length - 1][0] : 0, next = r.length && low > 0 ? low - 1 : null;
			if (!srv && !S.all) r = r.filter(function (h) { return X.MONEYN.test(h[1].op[0]); });
			return { rows: r.map(function (h) { return X.hiveRow(h, q, S.hps[c], c); }), next: next };
		}, function (e) { if (e.go != null) return { rows: [], next: e.go > 0 ? e.go : null }; throw e; }).then(function (o) {
			o.rows = got.concat(o.rows); return o.next != null && o.rows.length < 12 && left > 0 ? hist(c, q, o.next, left - 1, o.rows) : o;
		});
	}
	function more(my) {
		var c = S.cur.c, q = S.cur.q, m = S.more, p; S.cur.loading = true; paintRows();
		if (c === "xrp") p = xrp("account_tx", Object.assign({ account: q, limit: PER, ledger_index_min: -1, ledger_index_max: -1 }, m ? { marker: m } : {})).then(function (r) { S.more = r.marker || null; return r.transactions.map(function (t) { return X.xrpTx(t, q); }); });
		else if (X.fam(c) === "hive") p = hist(c, q, m, 6, []).then(function (o) { S.more = o.next; return o.rows; });
		else p = btc(c, "/address/" + q + "/txs" + (m ? "/chain/" + m : "")).then(function (r) { var conf = r.filter(function (t) { return t.status && t.status.confirmed; }); S.more = conf.length >= 25 ? conf[conf.length - 1].txid : null; return r.map(function (t) { return X.btcTx(t, q, c); }); });
		return p.then(function (rows) { if (!live(my)) return; S.cur.loading = false; S.rows = S.rows.concat(rows); paintRows(); }, function () { if (!live(my)) return; S.cur.loading = false; S.cur.rowErr = true; paintRows(); });
	}
	function head(name, extra) { return '<div class="cx-top"><h2 class="cx-h">' + name + '</h2><span class="cx-tag c-' + S.cur.c + '">' + X.CH[S.cur.c].name + '</span><span class="cx-top" style="margin:0">' + (extra || "") + '<button type="button" class="cx-mini" data-act="link">🔗 Copy link</button></span></div>'; }
	function starred() { return S.stars.findIndex(function (s) { return s.c === S.cur.c && s.q === S.cur.q; }); }
	function paintAcct() {
		var a = S.cur.a, q = S.cur.q, c = S.cur.c, on = starred() >= 0, w = worth(a.bal, a.cur), tot = a.total && a.total(), p = S.price[a.cur];
		out.innerHTML = head(X.fam(c) === "hive" ? "@" + esc(q) : '<span class="cx-mono">' + esc(q) + "</span>", '<button type="button" class="cx-mini" data-act="star" aria-pressed="' + on + '">' + (on ? "★ Saved" : "☆ Save") + '</button><button type="button" class="cx-mini" data-act="again">↻ Refresh</button>') +
			'<div class="cx-big">' + X.num(a.bal, X.fam(c) === "hive" ? 3 : 8) + " " + a.cur + "</div>" + '<p class="cx-small">' + (tot ? "Everything together about <b>" + tot + "</b>" : w ? "About <b>" + w + "</b>" : "") + (p && p.usd ? " at today's price of " + (p.usd < 1 ? "$" + p.usd.toPrecision(3) : X.usd(p.usd)) + " per " + a.cur : "") + (a.links ? (w || tot ? " · " : "") + a.links : "") + "</p>" +
			a.notes.map(function (n) { return '<div class="cx-warn">' + n + "</div>"; }).join("") + '<div class="cx-tiles">' + a.tiles().join("") + "</div>" +
			(a.tokens && a.tokens.length ? '<details class="cx-small"><summary>Tokens in this account (' + a.tokens.length + ")</summary>" + '<dl class="cx-facts">' + a.tokens.slice(0, 60).map(function (t) { return "<dt>" + esc(t.n) + "</dt><dd>" + X.num(t.v, 6) + " · made by " + link("xrp", "acct", t.by) + "</dd>"; }).join("") + "</dl><p>Anybody can make a token with any name. Only the maker's address tells you if it is the real one.</p></details>" : "") +
			'<div class="cx-two"><div><h3>Where the money came from and went</h3><div id="cx-mapbox"></div></div><div><div class="cx-top"><h3 style="flex:1 1 auto">History</h3>' + (X.fam(c) === "hive" ? '<button type="button" class="cx-mini" data-act="money" aria-pressed="' + !S.all + '">Money</button><button type="button" class="cx-mini" data-act="all" aria-pressed="' + S.all + '">Everything</button>' : "") + '<button type="button" class="cx-mini" data-act="csv">⬇ CSV</button></div><ul class="cx-list" id="cx-rows"></ul><div id="cx-more"></div></div></div>';
		paintRows();
	}
	function link(c, k, q, t) { return '<button type="button" class="cx-a' + (X.fam(c) === "hive" && k === "acct" ? "" : " cx-mono") + '" data-c="' + c + '" data-k="' + k + '" data-q="' + esc(q) + '">' + esc(t || (X.fam(c) === "hive" && k === "acct" ? "@" + q : q)) + "</button>"; }
	function name(c, a) { return X.fam(c) === "hive" ? "@" + a : X.short(a); }
	function rowHtml(r, i) {
		var ic = !r.ok ? "✕" : r.dir === "in" ? "↓" : r.dir === "out" ? "↑" : r.dir === "self" ? "↺" : "·", cl = !r.ok ? "is-out" : r.dir === "in" ? "is-in" : r.dir === "out" ? "is-out" : "";
		var who = r.other ? (r.dir === "in" ? "from " : "to ") + name(r.chain, r.other) : r.from && r.from !== S.cur.q ? "by " + name(r.chain, r.from) : "";
		return '<li><button type="button" class="cx-tx" data-row="' + i + '"' + (r.id ? "" : " disabled") + '><span class="cx-ic ' + cl + '" aria-hidden="true">' + ic + "</span><span>" + esc(r.label) + (who ? " " + esc(who) : "") + (r.ok ? "" : " (failed)") + "<small>" + (r.wait ? "waiting for a block" : '<span title="' + esc(new Date(r.t).toLocaleString()) + '">' + X.ago(r.t) + "</span>") + (r.tag != null ? " · tag " + esc(r.tag) : "") + (r.memo ? " · " + esc(r.memo.slice(0, 160)) : "") + '</small></span><span class="r ' + (r.ok ? cl : "") + '">' + (r.amt != null ? (r.dir === "in" ? "+" : r.dir === "out" ? "−" : "") + X.num(r.amt) + " " + esc(r.cur) + "<small>" + worth(r.amt, r.cur, r.issuer) + "</small>" : "") + "</span></button></li>";
	}
	function paintRows() {
		var u = $("cx-rows"); if (!u) return; u.innerHTML = S.rows.map(rowHtml).join("") || (S.cur.loading ? "" : '<li class="cx-small">' + (S.cur.rowErr ? "The history did not load. Press Refresh." : S.more != null && S.more !== "" ? "No payments in the newest entries. Older ones are still there: press the button, or Everything." : "Nothing here yet.") + "</li>");
		$("cx-more").innerHTML = S.cur.loading ? '<p class="cx-small"><span class="cx-spin"></span>Loading the history…</p>' : S.more != null && S.more !== "" ? '<button type="button" class="tu-btn" data-act="more">Show older ones</button>' : S.rows.length ? '<p class="cx-small">That is the beginning of the history' + (X.fam(S.cur.c) === "hive" && !S.all ? " (money only)" : "") + ".</p>" : "";
		paintMap();
	}

	/* ---------- the picture: this account in the middle, its partners around it ---------- */
	function paintMap() {
		var b = $("cx-mapbox"); if (!b) return; var curs = X.mainCur(S.rows), cur = curs.indexOf(S.mapCur) >= 0 ? S.mapCur : curs[0];
		if (!cur) { b.innerHTML = '<p class="cx-small">' + (S.cur.loading ? "" : "No payments to or from others in the history on show.") + "</p>"; return; }
		var P = X.partners(S.rows, cur, 10), W = 460, H = 400, cx = W / 2, cy = H / 2, max = Math.max.apply(null, P.map(function (p) { return Math.max(p.in, p.out); })), ti = 0, to = 0, L = "", N = "";
		S.rows.forEach(function (r) { if (r.cur === cur && r.other) { if (r.dir === "in") ti += r.amt; if (r.dir === "out") to += r.amt; } });
		P.forEach(function (p, i) {
			var a = -Math.PI / 2 + i * 2 * Math.PI / P.length, x = cx + 165 * Math.cos(a), y = cy + 145 * Math.sin(a), nx = -Math.sin(a), ny = Math.cos(a), w = function (v) { return (1.5 + 9 * Math.sqrt(v / max)).toFixed(1); };
			function line(from, k, cl) { var x1 = x + nx * k, y1 = y + ny * k, x2 = cx + nx * k, y2 = cy + ny * k, v = p[cl], d = from ? "M" + x1 + " " + y1 + "L" + x2 + " " + y2 : "M" + x2 + " " + y2 + "L" + x1 + " " + y1; return '<path class="' + (cl === "in" ? "fi" : "fo") + '" stroke-width="' + w(v) + '" d="' + d + '" opacity=".35" style="opacity:.35"/><path class="fl ' + (cl === "in" ? "fi" : "fo") + '" stroke-width="' + Math.min(4, w(v)) + '" d="' + d + '"/>'; }
			var both = p.in && p.out; if (p.in) L += line(true, both ? 6 : 0, "in"); if (p.out) L += line(false, both ? -6 : 0, "out");
			var nm = name(S.cur.c, p.who); if (nm.length > 17) nm = nm.slice(0, 15) + "…"; var t = (p.in ? "+" + X.num(p.in, p.in < 1 ? 4 : 2) : "") + (both ? " / " : "") + (p.out ? "−" + X.num(p.out, p.out < 1 ? 4 : 2) : "");
			N += '<g class="nd" tabindex="0" role="button" data-c="' + S.cur.c + '" data-k="acct" data-q="' + esc(p.who) + '" aria-label="Open ' + esc(name(S.cur.c, p.who)) + '"><title>' + esc(p.who) + "\n" + p.n + (p.n === 1 ? " payment" : " payments") + '</title><circle cx="' + x + '" cy="' + y + '" r="15"/><text x="' + x + '" y="' + (y + 5) + '" text-anchor="middle">' + p.n + '</text><text x="' + x + '" y="' + (y + (Math.sin(a) < -0.2 ? -33 : 31)) + '" text-anchor="middle">' + esc(nm) + '</text><text class="m" x="' + x + '" y="' + (y + (Math.sin(a) < -0.2 ? -20 : 45)) + '" text-anchor="middle">' + t + "</text></g>";
		});
		b.innerHTML = (curs.length > 1 ? '<div class="cx-pick" style="margin-top:0">' + curs.slice(0, 5).map(function (k) { return '<button type="button" class="cx-mini" data-cur="' + esc(k) + '" aria-pressed="' + (k === cur) + '">' + esc(k) + "</button>"; }).join("") + "</div>" : "") +
			'<svg class="cx-map" viewBox="0 -14 ' + W + " " + (H + 22) + '" role="group" aria-label="Payments with other accounts">' + L + N + '<g class="me"><circle cx="' + cx + '" cy="' + cy + '" r="34"/><text x="' + cx + '" y="' + (cy + 5) + '" text-anchor="middle">' + esc(X.fam(S.cur.c) === "hive" && S.cur.q.length < 8 ? "@" + S.cur.q : "This") + '</text></g></svg><div class="cx-key"><span class="is-in">● came in: ' + X.num(ti, 2) + " " + esc(cur) + '</span><span class="is-out">● went out: ' + X.num(to, 2) + " " + esc(cur) + '</span></div><p class="cx-small">From the ' + S.rows.length + " entries loaded, the biggest partners first. The number in a circle is how many payments. Tap one to follow the money.</p>";
	}

	/* ---------- one transaction ---------- */
	function txn(c, q, my) {
		var p = c === "xrp" ? xrp("tx", { transaction: q.toUpperCase(), binary: false }).then(function (j) { return { r: X.xrpTx(j), raw: j }; })
			: X.fam(c) === "btc" ? btc(c, "/tx/" + q.toLowerCase()).then(function (j) { return { r: X.btcTx(j, "", c), raw: j }; })
			: Promise.all([hive(c, "get_transaction", [q]), props(c), c === "blurt" ? hive(c, "get_chain_properties", []).catch(function () { return null; }) : null]).then(function (z) { var j = z[0]; if (z[2]) FLAT = z[2].operation_flat_fee; return hive(c, "get_block_header", [j.block_num]).then(function (h) { var L = j.operations.map(function (op) { return X.hiveOp(op, { id: q, t: Date.parse(h.timestamp + "Z"), block: j.block_num, hp: S.hps[c], c: c }); }); return { r: L[0], list: L, raw: j }; }); });
		return p.then(function (o) { if (!live(my)) return; S.cur.repaint = function () { paintTx(c, o); }; paintTx(c, o); });
	}
	function paintTx(c, o) {
		var r = o.r, w = worth(r.amt, r.cur, r.issuer), f = [["When", r.wait ? "Not in a block yet" : r.t ? esc(new Date(r.t).toLocaleString()) + " (" + X.ago(r.t) + ")" : "Not final yet"], ["What", esc(r.label)]];
		if (r.amt != null) f.push(["Amount", "<b>" + X.num(r.amt, 8) + " " + esc(r.cur) + "</b>" + (w ? " (about " + w + " today)" : "") + (r.issuer ? "<br>Token made by " + link("xrp", "acct", r.issuer) : "")]);
		if (X.fam(c) !== "btc") { if (r.from) f.push(["From", link(c, "acct", r.from)]); if (r.to) f.push(["To", link(c, "acct", r.to)]); }
		if (r.tag != null) f.push(["Destination tag", esc(r.tag)]); if (r.memo) f.push(["Memo", esc(r.memo)]);
		if (X.fam(c) !== "hive") f.push(["Fee", X.num(r.fee, 8) + " " + r.feeCur + (worth(r.fee, r.feeCur) ? " (" + worth(r.fee, r.feeCur) + ")" : "")]); else f.push(["Fee", c === "blurt" ? "A small one: " + esc(FLAT || "a fixed amount") + " for each step today, plus a little for its size" : "None (" + X.CH[c].name + " has no fees)"]);
		if (r.block) f.push([c === "xrp" ? "Ledger" : "Block", link(c, "block", r.block, X.num(r.block, 0))]); f.push(["Transaction", '<span class="cx-mono">' + esc(S.cur.q) + "</span>"]);
		function side(o, t) { var k = Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }); return "<div><h3>" + t + " (" + k.length + ')</h3><dl class="cx-facts" style="grid-template-columns:minmax(0,1fr) auto">' + k.slice(0, 40).map(function (a) { return "<dd>" + (a === "?" ? "unusual script" : link(c, "acct", a)) + "</dd><dd><b>" + X.num(o[a] / 1e8, 8) + "</b></dd>"; }).join("") + "</dl>" + (k.length > 40 ? '<p class="cx-small">and ' + (k.length - 40) + " more</p>" : "") + "</div>"; }
		out.innerHTML = head(r.ok ? "Transaction" : "Failed transaction") + '<p style="font-size:1.15em;line-height:1.45">' + esc(X.say(r)) + "</p>" + (r.wait ? '<div class="cx-warn">It is waiting for a miner. Until it is in a block it is not final.</div>' : "") + (!r.ok ? '<div class="cx-warn is-bad">No money moved. The network answered <b>' + esc(r.why) + "</b>.</div>" : "") +
			'<dl class="cx-facts">' + f.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + x[1] + "</dd>"; }).join("") + "</dl>" + (X.fam(c) === "btc" ? '<div class="cx-two">' + side(r.ins, "Paid by") + side(r.outs, "Paid to") + '</div><p class="cx-small">An address in both lists usually got its own change back.</p>' : "") +
			(o.list && o.list.length > 1 ? "<h3>All " + o.list.length + ' steps in it</h3><ul class="cx-list">' + o.list.slice(0, 60).map(function (x) { return '<li class="cx-small">' + esc(X.say(x)) + (x.memo ? " " + esc(x.memo.slice(0, 200)) : "") + "</li>"; }).join("") + "</ul>" : "") + '<details class="cx-small"><summary>Everything, as the network stores it</summary><pre class="cx-raw">' + esc(JSON.stringify(o.raw, null, 2).slice(0, 60000)) + "</pre></details>";
	}

	/* ---------- one block ---------- */
	function block(c, q, my) {
		var p;
		if (c === "xrp") p = xrp("ledger", { ledger_index: +q, transactions: true, expand: true }).then(function (j) { var l = j.ledger, L = l.transactions.map(function (t) { var tx = t.tx_json || t; return X.xrpTx({ tx: Object.assign({ hash: t.hash || tx.hash, date: l.close_time, ledger_index: +q }, tx), meta: t.metaData || t.meta }); }); return { t: (l.close_time + X.XEPOCH) * 1000, n: L.length, L: L, f: [["XRP in existence", X.num(+l.total_coins / 1e6, 0)], ["Ledger code", '<span class="cx-mono">' + esc(l.ledger_hash || j.ledger_hash) + "</span>"]] }; });
		else if (X.fam(c) === "hive") p = hive(c, "get_block", [+q]).then(function (b) { if (!b) throw nf(); var L = []; b.transactions.forEach(function (t, i) { t.operations.forEach(function (op) { L.push(X.hiveOp(op, { id: b.transaction_ids[i], t: Date.parse(b.timestamp + "Z"), block: +q, hp: S.hps[c], c: c })); }); }); return { t: Date.parse(b.timestamp + "Z"), n: b.transactions.length, L: L, f: [["Made by", link(c, "acct", b.witness)], ["Block code", '<span class="cx-mono">' + esc(b.block_id) + "</span>"]] }; });
		else p = (/^\d+$/.test(q) ? btc(c, "/block-height/" + q) : Promise.resolve(q)).then(function (h) { return Promise.all([get(BN[c][0] + "/v1/block/" + h).catch(function () { return btc(c, "/block/" + h); }), btc(c, "/block/" + h + "/txs")]); }).then(function (z) { var b = z[0]; S.cur.h = b.height; return { h: b.height, t: b.timestamp * 1000, n: b.tx_count, L: z[1].map(function (t) { return X.btcTx(t, "", c); }), f: [["Made by", esc(b.extras && b.extras.pool && b.extras.pool.name || "unknown miner")], ["Size", (b.size < 1e5 ? X.num(b.size / 1e3, 1) + " KB" : X.num(b.size / 1e6, 2) + " MB")], ["Block code", '<span class="cx-mono">' + esc(b.id) + "</span>"]] }; });
		return p.then(function (b) { if (!live(my)) return; S.rows = b.L; S.cur.repaint = function () { paintBlock(c, b); }; paintBlock(c, b); });
	}
	function paintBlock(c, b) {
		var h = b.h != null ? b.h : +S.cur.q, d = S.cur.d, kinds = {}; b.L.forEach(function (r) { kinds[r.label] = (kinds[r.label] || 0) + 1; });
		var ks = Object.keys(kinds).sort(function (x, y) { return kinds[y] - kinds[x]; }).slice(0, 8), mx = kinds[ks[0]] || 1;
		out.innerHTML = head((c === "xrp" ? "Ledger " : "Block ") + X.num(h, 0), '<button type="button" class="cx-mini" data-c="' + c + '" data-k="block" data-q="' + (h - 1) + '"' + (h ? "" : " disabled") + '>‹ Before</button><button type="button" class="cx-mini" data-c="' + c + '" data-k="block" data-q="' + (h + 1) + '">After ›</button>') +
			(d.chains.length > 1 ? '<p class="cx-small">The same number on: ' + d.chains.filter(function (x) { return x !== c; }).map(function (x) { return link(x, "block", h, X.CH[x].name); }).join(" · ") + "</p>" : "") +
			'<dl class="cx-facts"><dt>Made</dt><dd>' + esc(new Date(b.t).toLocaleString()) + " (" + X.ago(b.t) + ")</dd><dt>Transactions</dt><dd><b>" + X.num(b.n, 0) + "</b></dd>" + b.f.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + x[1] + "</dd>"; }).join("") + "</dl>" +
			(ks.length > 1 ? "<h3>What is in it</h3>" + '<dl class="cx-facts">' + ks.map(function (k) { return "<dt>" + esc(k) + '</dt><dd><span style="display:inline-block;vertical-align:middle;height:.8em;border-radius:.3em;background:var(--accent);width:' + (70 * kinds[k] / mx).toFixed(1) + '%"></span> ' + kinds[k] + "</dd>"; }).join("") + "</dl>" : "") +
			"<h3>" + (b.L.length < b.n && X.fam(c) === "btc" ? "The first " + b.L.length + " of them" : "All of them") + '</h3><ul class="cx-list" id="cx-blk">' + b.L.slice(0, 100).map(rowHtml).join("") + "</ul>" + (b.L.length > 100 ? '<p class="cx-small">and ' + (b.L.length - 100) + " more</p>" : "") + (b.n ? "" : '<p class="cx-small">This one is empty.</p>');
	}

	/* ---------- live blocks ---------- */
	var LV = {}, FEE = {}, ws = null, wsT = 0, seen = false;
	var OFF = { steem: 1, blurt: 1 }; try { var so = JSON.parse(localStorage.getItem("mes-crypto-explorer:off") || "null"); if (so && typeof so === "object") OFF = so; } catch (e) {}
	Object.keys(X.CH).forEach(function (c) { LV[c] = []; });
	$("cx-lanes").innerHTML = '<div class="cx-pick" id="cx-lp" role="group" aria-label="Chains to watch"></div>' + Object.keys(X.CH).map(function (c) { return '<div class="cx-lane" id="cx-l-' + c + '" style="--lc:var(--cx-' + c + ')"><div class="cx-lh" id="cx-lh-' + c + '"></div><div class="cx-belt" id="cx-b-' + c + '"><span class="cx-small"><span class="cx-spin"></span>Waiting for the next one…</span></div></div>'; }).join("");
	function paintLp() { $("cx-lp").innerHTML = "<span>Watch:</span>" + Object.keys(X.CH).map(function (c) { $("cx-l-" + c).hidden = !!OFF[c]; return '<button type="button" class="cx-mini" data-lane="' + c + '" aria-pressed="' + !OFF[c] + '">' + X.CH[c].name + "</button>"; }).join(""); }
	$("cx-lanes").addEventListener("click", function (e) { var b = e.target.closest("[data-lane]"); if (!b) return; var c = b.dataset.lane; if (OFF[c]) delete OFF[c]; else OFF[c] = 1; try { localStorage.setItem("mes-crypto-explorer:off", JSON.stringify(OFF)); } catch (x) {} paintLp(); var f = $("cx-lp").querySelector('[data-lane="' + c + '"]'); if (f) f.focus(); if (OFF.xrp && ws) { var w = ws; ws = null; w.onclose = null; w.close(); } wake(); });
	paintLp();
	function paintLanes() { Object.keys(X.CH).forEach(function (c) { var C = X.CH[c], p = S.price[C.sym], ch = p && p.usd_24h_change; $("cx-lh-" + c).innerHTML = "<b>" + C.name + "</b>" + (p && p.usd ? "<span>" + (p.usd < 1 ? "$" + p.usd.toPrecision(3) : X.usd(p.usd)) + ' <span class="' + (ch >= 0 ? "is-in" : "is-out") + '">' + (ch >= 0 ? "▲" : "▼") + " " + Math.abs(ch || 0).toFixed(1) + "%</span></span>" : "") + "<small>a new " + C.block + " every " + C.every + (FEE[c] ? " · fee " + FEE[c] : "") + "</small>"; }); }
	function add(c, h, line, t, quiet) {
		if (LV[c].some(function (b) { return b.h === h; })) return; LV[c].unshift({ h: h, l: line, t: t }); LV[c].sort(function (a, b) { return b.h - a.h; }); LV[c] = LV[c].slice(0, 14);
		$("cx-b-" + c).innerHTML = LV[c].map(function (b) { return '<button type="button" class="cx-bl' + (b.h === h && !quiet ? " cx-new" : "") + '" data-c="' + c + '" data-k="block" data-q="' + b.h + '"><b>' + X.num(b.h, 0) + "</b><small>" + esc(b.l) + "</small><small>" + (X.fam(c) === "btc" ? X.ago(b.t) : new Date(b.t).toLocaleTimeString()) + "</small></button>"; }).join("");
	}
	function on() { return seen && !document.hidden; }
	function openWs() {
		if (ws || !on() || OFF.xrp || !window.WebSocket) return; try { ws = new WebSocket(["wss://xrplcluster.com", "wss://s1.ripple.com"][wsT++ % 2]); } catch (e) { return; }
		ws.onopen = function () { ws.send(JSON.stringify({ command: "subscribe", streams: ["ledger"] })); };
		ws.onmessage = function (e) { var j; try { j = JSON.parse(e.data); } catch (x) { return; } if (j.type === "ledgerClosed") { FEE.xrp = X.num(j.fee_base / 1e6, 6) + " XRP"; add("xrp", j.ledger_index, X.num(j.txn_count, 0) + " transactions", (j.ledger_time + X.XEPOCH) * 1000); } };
		ws.onclose = function () { ws = null; if (on()) setTimeout(openWs, 6000); };
	}
	function watch(c) { return on() && !OFF[c]; }
	function tickHive() { X.NAMED.forEach(function (c) { if (watch(c)) props(c).then(function (g) { FEE[c] = c === "blurt" ? "small" : "none"; add(c, g.head_block_number, "by @" + g.current_witness, Date.parse(g.time + "Z")); }).catch(function () {}); }); }
	function tickBtc() { ["btc", "ltc"].forEach(function (c) { if (!watch(c)) return; btc(c, "/blocks").then(function (L) { L.slice().reverse().forEach(function (b, i) { add(c, b.height, X.num(b.tx_count, 0) + " transactions", b.timestamp * 1000, i < L.length - 1); }); }).catch(function () {}); get(BN[c][0] + "/v1/fees/recommended").then(function (f) { FEE[c] = "about " + f.halfHourFee + (c === "btc" ? " sat/vB" : " litoshi/vB"); paintLanes(); }).catch(function () {}); }); }
	function wake() { if (document.hidden || !seen) { if (ws) { var w = ws; ws = null; w.onclose = null; w.close(); } return; } openWs(); tickHive(); if ((!LV.btc.length && !OFF.btc) || (!LV.ltc.length && !OFF.ltc)) tickBtc(); }
	paintLanes(); setInterval(tickHive, 3000); setInterval(tickBtc, 60000); setInterval(function () { if (!document.hidden) prices(); }, 180000); document.addEventListener("visibilitychange", wake);
	if (window.IntersectionObserver) new IntersectionObserver(function (e) { var v = e[e.length - 1].isIntersecting; if (v !== seen) { seen = v; wake(); } }).observe($("cx-live")); else { seen = true; wake(); }

	/* ---------- clicks ---------- */
	$("cx-form").addEventListener("submit", function (e) { e.preventDefault(); look($("cx-in").value); });
	$("cx-pick").addEventListener("click", function (e) { var b = e.target.closest("[data-pick]"); if (b) { S.pick = b.dataset.pick; paintPick(); if ($("cx-in").value.trim() && S.cur && S.cur.kind === "block" && S.pick) look($("cx-in").value); } });
	$("cx-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-star],[data-ex]"); if (!b) return; var s = b.dataset.star != null ? S.stars[+b.dataset.star] : EX[+b.dataset.ex]; look(s.q, s.c, s.k || "acct"); });
	function act(e) {
		var b = e.target.closest("[data-act],[data-row],[data-k],[data-cur]"); if (!b) return; var a = b.dataset.act;
		if (b.dataset.k) { look(b.dataset.q, b.dataset.c, b.dataset.k); return; }
		if (b.dataset.cur) { S.mapCur = b.dataset.cur; paintMap(); return; }
		if (b.dataset.row != null) { var r = S.rows[+b.dataset.row]; if (r && r.id) look(r.id, r.chain, "tx"); return; }
		if (a === "again") open(S.cur.d, S.cur.i, 1);
		else if (a === "more") more(S.busy);
		else if (a === "money" || a === "all") { S.all = a === "all"; S.rows = []; S.more = null; S.busy++; paintAcct(); more(S.busy); }
		else if (a === "link") { var u = "https://mes.fm/crypto-explorer" + location.hash; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast("Link copied"); }, function () { toast("Copy the address of this page to share it"); }); }
		else if (a === "star") { var i = starred(); if (i >= 0) S.stars.splice(i, 1); else S.stars.unshift({ c: S.cur.c, q: S.cur.q }); try { localStorage.setItem("mes-crypto-explorer:stars", JSON.stringify(S.stars.slice(0, 30))); } catch (x) {} toast(i >= 0 ? "Removed" : "Saved above, on this device"); paintChips(); paintAcct(); }
		else if (a === "csv") { if (!S.rows.length) return; var l = document.createElement("a"); l.href = URL.createObjectURL(new Blob(["\ufeff" + X.csv(S.rows)], { type: "text/csv" })); l.download = S.cur.c + "-" + S.cur.q + ".csv"; l.click(); setTimeout(function () { URL.revokeObjectURL(l.href); }, 5000); toast("Saved the " + S.rows.length + " entries on show"); }
	}
	out.addEventListener("click", act); $("cx-lanes").addEventListener("click", act);
	out.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.closest("g[data-k]")) { e.preventDefault(); act(e); } });
	function fromHash(first) {
		var m = location.hash.match(/^#(xrp|hive|btc|pixa|steem|blurt|ltc)\/(acct|tx|block)\/(.+)$/); if (!m) { if (!first) { S.busy++; S.cur = null; out.hidden = true; $("cx-in").value = ""; } return; }
		var q; try { q = decodeURIComponent(m[3]); } catch (e) { return; } if (X.secret(q)) { history.replaceState(null, "", location.pathname + location.search); look(q); return; }
		if (m[2] === "block" ? !/^(\d{1,10}|[0-9a-f]{64})$/.test(q) : !/^[A-Za-z0-9.\-]{3,90}$/.test(q)) return;
		open({ kind: m[2], q: q, chains: [m[1]] }, 0, first ? 2 : 1);
	}
	window.addEventListener("popstate", function () { fromHash(false); }); window.addEventListener("hashchange", function () { if (!S.cur || location.hash !== "#" + S.cur.c + "/" + S.cur.kind + "/" + encodeURIComponent(S.cur.q)) fromHash(false); });
	var qp = new URLSearchParams(location.search).get("c"); if (X.CH[qp]) S.pick = qp;
	paintPick(); paintChips(); prices(); fromHash(true);
	function panel() { if (window.MESPanel && !panel.d) { panel.d = 1; MESPanel.add($("cx-app"), { bar: $("cx-bar"), title: "Crypto Explorer", step: false }); } }
	if (document.readyState === "complete") panel(); else window.addEventListener("load", panel);
	window.MESCXApp = { S: S, look: look, LV: LV };
}());
