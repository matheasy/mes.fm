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
	/* who opened an XRP account: its very first transaction holds the CreatedNode. {by, t, how, id}, {old: true} for accounts older than the
	   oldest ledger that still exists (32570), null when this server does not go back far enough */
	function xrpMaker(r, acct) {
		var o = ((r || {}).transactions || [])[0]; if (!o) return null; var tx = o.tx || o.tx_json || {}, made = 0;
		((o.meta || {}).AffectedNodes || []).forEach(function (n) { var c = n.CreatedNode, f = c && c.NewFields; if (c && c.LedgerEntryType === "AccountRoot" && f && f.Account === acct) made = +f.Balance / 1e6 || 0.000001; });
		if (made) return { by: tx.Account, t: tx.date != null ? (tx.date + XEPOCH) * 1000 : 0, how: "with " + num(made, 2) + " XRP", id: tx.hash || o.hash };
		return r.ledger_index_min <= 32570 ? { old: true } : null;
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
	/* who made an account of the Hive family, from its oldest history entries: {by, t, how, id}; {self: true} = made by mining or by the chain itself */
	function hiveMaker(list, acct) {
		for (var i = 0; i < (list || []).length; i++) {
			var h = list[i][1], t = h.op[0], v = h.op[1], id = /^0*$/.test(h.trx_id || "") ? "" : h.trx_id, at = Date.parse(h.timestamp + "Z");
			if (t === "pow" || t === "pow2") return { self: true, t: at, how: "by mining", id: id };
			if (v.new_account_name !== acct) continue;
			if (!v.creator || v.creator === acct) return { self: true, t: at, how: "by the network itself", id: id };
			return { by: v.creator, t: at, id: id, how: t === "create_claimed_account" ? "with a free account ticket" : parseFloat(v.fee) > 0 ? "for " + num(parseFloat(v.fee), 3) + " " + String(v.fee).split(" ")[1] : "" };
		}
		return null;
	}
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
	/* ---------- leaderboards: the biggest holders. A row is [account, amount, label, locked part]; the same code runs in api/crypto-rich.js ---------- */
	/* div = how many of the smallest units make one coin. staked = the board has a "staked" part that no liquid holder has */
	var BOARDS = {
		"xrp:XRP": { c: "xrp", cur: "XRP", name: "XRP" }, "btc:BTC": { c: "btc", cur: "BTC", name: "Bitcoin" }, "ltc:LTC": { c: "ltc", cur: "LTC", name: "Litecoin" },
		"hive:HIVE": { c: "hive", cur: "HIVE", name: "HIVE (not staked)" }, "hive:HBD": { c: "hive", cur: "HBD", name: "HBD (Hive Dollars)" }, "hive:HP": { c: "hive", cur: "HP", name: "Hive Power (staked)" },
		"pixa:PIXA": { c: "pixa", cur: "PIXA", name: "PIXA (not staked)" }, "pixa:PXS": { c: "pixa", cur: "PXS", name: "PXS" }, "pixa:PXP": { c: "pixa", cur: "PXP", name: "Pixa Power (staked)" },
		"steem:STEEM": { c: "steem", cur: "STEEM", name: "STEEM (not staked)" }, "steem:SBD": { c: "steem", cur: "SBD", name: "SBD (Steem Dollars)" }, "steem:SP": { c: "steem", cur: "SP", name: "Steem Power (staked)" }
	};
	var NOBOARD = { blurt: "There is no leaderboard for Blurt: no free public server hands out a list of its biggest holders, and the two Blurt servers would have to be asked for all 1.4 million accounts one after the other. We show nothing here rather than old or guessed numbers. You can still look up any Blurt name above." };
	/* "xrp:RLUSD.rMxC..." (a token of the XRP Ledger) or one of BOARDS -> the board, else null */
	function board(id) {
		if (Object.prototype.hasOwnProperty.call(BOARDS, id)) return BOARDS[id];
		var m = String(id || "").match(/^xrp:([A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[0-9A-Fa-f]{40})\.(r[1-9A-HJ-NP-Za-km-z]{24,34})$/); if (!m || m[1] === "XRP") return null;
		return { c: "xrp", cur: curName(m[1]), name: curName(m[1]), token: m[1] + "." + m[2], issuer: m[2] };
	}
	/* names that the owners published or that were widely reported; never a guess from the look of a name */
	var KNOWN = {
		btc: { bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97: "Bitfinex", bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2: "Robinhood", "34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo": "Binance", "3M219KR5vEneNb47ewrPfWyb5jQ2DjxRP6": "Binance", bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h: "Binance", "39884E3j6KZj82FK4vcCrkUvWYL5MQaS3v": "Binance", bc1qjasf9z3h7w3jspkhtgatgpyvvzgpa2wwd2lr0eh5tx44reyn2k7sfc27a4: "Tether", bc1qazcm763858nkj2dj986etajv6wquslv8uxwczt: "Bitfinex hack, recovered", "1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF": "Mt. Gox theft, 2011" },
		hive: { "hive.fund": "Hive's community fund", "null": "Destroyed coins", "cold.dunamu": "Upbit (exchange)", upbitshotwallet1: "Upbit (exchange)", upbitshotwallet2: "Upbit (exchange)", "binance-hot2": "Binance (exchange)", "binance-hivehw": "Binance (exchange)", bithumbsend4: "Bithumb (exchange)", mxchive: "MEXC (exchange)" },
		steem: { "steem.dao": "Steem's community fund", "null": "Destroyed coins", "cold.dunamu": "Upbit (exchange)", upbitshotwallet2: "Upbit (exchange)", "binance-hot2": "Binance (exchange)", gateiodeposit: "Gate (exchange)", steemit: "Steemit, the company", misterdelegation: "Steemit, the company" },
		pixa: { "pixa.omnibus": "Pixa's community fund", "null": "Destroyed coins" }
	};
	function known(c, a) { var k = KNOWN[c]; return k && Object.prototype.hasOwnProperty.call(k, a) ? k[a] : ""; }
	function big(rows, max) { return rows.filter(function (r) { return r[0] && r[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, max || 1000); }
	/* one reader for each source */
	function richHive(j, c, f) { return big((j.holders_result || []).map(function (h) { return [h.account, +h.value * f, known(c, h.account)]; })); }
	function richSds(j, f) { if (!j || j.code !== 0 || !j.result) throw new Error("unexpected answer"); var n = j.result.cols.name, k = Object.keys(j.result.cols).filter(function (x) { return x !== "name"; })[0], v = j.result.cols[k]; return big(j.result.rows.map(function (r) { return [r[n], r[v] * f, known("steem", r[n])]; })); }
	function nai(x) { return x ? +x.amount / Math.pow(10, x.precision) : 0; }
	function richPixa(list, cur, hp) { return big(list.map(function (a) { return [a.name, cur === "PXP" ? nai(a.vesting_shares) * hp : cur === "PXS" ? nai(a.pxs_balance) + nai(a.savings_pxs_balance) : nai(a.balance) + nai(a.savings_balance), known("pixa", a.name)]; })); }
	function xname(n) { return n && n.name ? String(n.name).slice(0, 60) : ""; }
	function richXrp(list) { return big(list.map(function (a) { return [a.account, a.supply / 1e6, xname(a.name), (a.escrow || 0) / 1e6]; })); }
	function richTok(list, names) { return big(list.map(function (a) { return [a.account, -a.balance, xname(names[a.account])]; })); }
	/* the first lines of a list "address <tab> satoshis" that is sorted already; the last line can be cut in half */
	function richTsv(text, c) { var L = text.split("\n"); L.pop(); return big(L.map(function (l) { var p = l.split("\t"); return /^\d+$/.test(p[1] || "") ? [p[0], p[1] / 1e8, known(c, p[0])] : ["", 0]; })); }
	/* coins made until a block height: 50 per block, half as much after every 210,000 (Litecoin: 840,000) blocks */
	function mined(c, h) { var step = c === "ltc" ? 840000 : 210000, left = h + 1, sat = 50e8, s = 0; while (left > 0 && sat >= 1) { s += Math.min(left, step) * sat; left -= step; sat = Math.floor(sat / 2); } return s / 1e8; }
	/* the parts of a pie: the first n holders, the others of the list, the staked coins, everyone else. Adds up to the supply.
	   k = what a part is, slot = its colour (follows the holder, not what is switched on) */
	function parts(d, n) {
		var R = d.rows, sum = 0, P = R.slice(0, n).map(function (r, i) { sum += r[1]; return { id: r[0], k: "acct", v: r[1], label: r[2] || "", from: i + 1, to: i + 1, slot: i + 1 }; });
		[[n, 100], [Math.max(n, 100), 1000]].forEach(function (g, i) { var L = R.slice(g[0], g[1]), v = L.reduce(function (a, r) { return a + r[1]; }, 0); if (L.length) { sum += v; P.push({ id: "~" + i, k: "group", v: v, from: g[0] + 1, to: g[0] + L.length, slot: 0 }); } });
		if (d.staked > 0) { sum += d.staked; P.push({ id: "~s", k: "staked", v: d.staked, slot: 0 }); }
		if (d.supply - sum > d.supply * 1e-9) P.push({ id: "~r", k: "rest", v: d.supply - sum, slot: 0 });
		return P;
	}
	/* how much of the supply the first 1, 10, 50, 100, 500 and 1,000 hold together */
	function conc(d) { var a = 0, out = []; d.rows.forEach(function (r, i) { a += r[1]; if ([1, 10, 50, 100, 500, 1000].indexOf(i + 1) >= 0 || (i === d.rows.length - 1 && i > 0)) out.push({ n: i + 1, v: a, p: a / d.supply }); }); return out; }
	/* rows of the table after search and sorting; the rank stays the place in the whole list */
	function rank(rows, q, key, up) {
		q = String(q || "").trim().toLowerCase().replace(/^@/, ""); var L = rows.map(function (r, i) { return { i: i, a: r[0], v: r[1], l: r[2] || "", x: r[3] || 0 }; }).filter(function (r) { return !q || r.a.toLowerCase().indexOf(q) >= 0 || r.l.toLowerCase().indexOf(q) >= 0; });
		L.sort(function (a, b) { var d = key === "a" ? (a.a.toLowerCase() < b.a.toLowerCase() ? -1 : 1) : key === "l" ? (!a.l - !b.l) || a.l.localeCompare(b.l) || a.i - b.i : a.i - b.i; return up === false && !(key === "l" && !a.l !== !b.l) ? -d : d; }); return L;
	}
	function pct(p) { p *= 100; return !isFinite(p) ? "?" : p === 0 ? "0%" : p < 0.001 ? "under 0.001%" : (p >= 10 ? p.toFixed(1) : p >= 0.1 ? p.toFixed(2) : p.toFixed(3)) + "%"; }
	function brief(n) { var a = Math.abs(n), u = [[1e15, "Q"], [1e12, "T"], [1e9, "B"], [1e6, "M"], [1e4, "K"]]; for (var i = 0; i < u.length; i++) if (a >= u[i][0]) { var x = n / (u[i][1] === "K" ? 1e3 : u[i][0]); return num(x, Math.abs(x) >= 100 ? 0 : 1) + u[i][1]; } return num(n, a >= 100 ? 0 : 2); }
	/* a ring segment from share a to share b (0..1, clockwise from the top) */
	function arc(cx, cy, R, r, a, b) {
		if (b - a > 0.99999) b = a + 0.99999; var p = function (q, t) { t = t * 2 * Math.PI - Math.PI / 2; return (cx + q * Math.cos(t)).toFixed(2) + " " + (cy + q * Math.sin(t)).toFixed(2); }, l = b - a > 0.5 ? 1 : 0;
		return "M" + p(R, a) + "A" + R + " " + R + " 0 " + l + " 1 " + p(R, b) + "L" + p(r, b) + "A" + r + " " + r + " 0 " + l + " 0 " + p(r, a) + "Z";
	}
	/* zoom of the transfer picture around a point; the view is {k, x, y}: shown = k * point + (x, y) */
	function zoomAt(v, f, px, py) { var k = Math.max(0.4, Math.min(6, v.k * f)), g = k / v.k; return { k: k, x: px - (px - v.x) * g, y: py - (py - v.y) * g }; }
	function richCsv(d) { var q = function (s) { s = String(s == null ? "" : s); if (/^[=+@\-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }; return ["Rank,Account,Label,Balance (" + d.cur + "),Share of supply (%),Data from"].concat(d.rows.map(function (r, i) { return [i + 1, q(r[0]), q(r[2]), r[1], (100 * r[1] / d.supply).toFixed(6), d.at].join(","); })).join("\r\n"); }
	return { BOARDS: BOARDS, NOBOARD: NOBOARD, board: board, known: known, richHive: richHive, richSds: richSds, richPixa: richPixa, richXrp: richXrp, richTok: richTok, richTsv: richTsv, mined: mined, parts: parts, conc: conc, rank: rank, pct: pct, brief: brief, arc: arc, zoomAt: zoomAt, richCsv: richCsv,
		CH: CH, fam: fam, NAMED: NAMED, MONEY: MONEY, PIXAMORE: PIXAMORE, MONEYN: MONEYN, haveBlock: haveBlock, detect: detect, secret: secret, num: num, usd: usd, short: short, ago: ago, xrpTx: xrpTx, xrpMaker: xrpMaker, hiveMaker: hiveMaker, xDelta: xDelta, xAmt: xAmt, curName: curName, utf: utf, hiveOp: hiveOp, hiveRow: hiveRow, hAmt: hAmt0, opFilter: opFilter, btcTx: btcTx, partners: partners, mainCur: mainCur, say: say, csv: csv, XEPOCH: XEPOCH };
}));
