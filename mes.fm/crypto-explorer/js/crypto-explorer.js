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
		S.price = { XRP: j.ripple, HIVE: j.hive, HP: j.hive, BTC: j.bitcoin, HBD: j.hive_dollar, LTC: j.litecoin, STEEM: j.steem, SP: j.steem, SBD: j["steem-dollars"], BLURT: j.blurt, BP: j.blurt }; paintLanes(); if (S.cur && S.cur.repaint) S.cur.repaint(); if (R.d && !rich.contains(document.activeElement)) paintRich(); }).catch(function () {}); }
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
		return ({ xrp: aXrp, hive: aHive, btc: aBtc })[X.fam(c)](q, c).then(function (a) { if (!live(my)) return; S.cur.a = a; S.cur.repaint = paintAcct; paintAcct(); if (X.fam(c) !== "btc") findMaker(c, q, a); return more(my); });
	}
	function day(t) { return new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); }
	/* who made the account: asked on its own so a slow answer never holds the page back; the tile says so while it waits and goes away when nobody knows */
	function madeTile(c, m) {
		var h = m === undefined ? '<small>' + (c === "xrp" ? "Opened by" : "Made by") + '</small><b><span class="cx-spin"></span></b>' : "";
		if (m) { var L = c === "xrp" ? "Opened by" : "Made by", s = [m.how, m.t ? day(m.t) : ""].filter(Boolean).join(", ");
			h = "<small>" + L + "</small><b>" + (m.by ? link(c, "acct", m.by, X.fam(c) === "hive" ? "" : X.short(m.by)) : m.old ? "One of the first" : "Nobody else") + "</b><small>" + (m.old ? (c === "blurt" ? "Copied over when Blurt began in July 2020" : "Older than the oldest record that still exists (January 2013)") : (m.id ? link(c, "tx", m.id, s || "See it") : esc(s))) + "</small>"; }
		return '<div class="cx-tile" id="cx-made"' + (h ? "" : " hidden") + ">" + h + "</div>";
	}
	function findMaker(c, q, a) {
		var x = X.fam(c) === "hive", srv = c === "hive" || c === "pixa";   // Steem and Blurt want start >= limit and give one more than asked
		(a.made ? Promise.resolve(a.made) : x ? hive(c, "get_account_history", srv ? [q, 0, 1] : [q, 1, 1]).then(function (r) { r.sort(function (m, n) { return m[0] - n[0]; }); return X.hiveMaker(r, q); })
			: xrp("account_tx", { account: q, limit: 1, forward: true, ledger_index_min: -1, ledger_index_max: -1 }).then(function (r) { return X.xrpMaker(r, q); })).catch(function () { return null; })
			.then(function (m) { a.made = m || null; var e = $("cx-made"); if (e && S.cur && S.cur.a === a) e.outerHTML = madeTile(c, a.made); });
	}
	function aXrp(q) {
		return Promise.all([xrp("account_info", { account: q, ledger_index: "validated" }), xrp("account_lines", { account: q, ledger_index: "validated", limit: 200 }).catch(function () { return { lines: [] }; }), xrp("server_info", {}).catch(function () { return null; })]).then(function (r) {
			var a = r[0].account_data, vl = r[2] && r[2].info && r[2].info.validated_ledger, base = vl ? vl.reserve_base_xrp : 1, inc = vl ? vl.reserve_inc_xrp : 0.2, bal = +a.Balance / 1e6, res = base + inc * a.OwnerCount, fl = r[0].account_flags || {};
			var tk = r[1].lines.filter(function (l) { return +l.balance > 0; }).sort(function (x, y) { return y.balance - x.balance; });
			var me = { bal: bal, cur: "XRP", tiles: function () { return [tile("Free to spend", X.num(Math.max(0, bal - res), 2) + " XRP"), tile("Locked as reserve", X.num(res, 2) + " XRP", "The network keeps this while the account exists"), tile("Tokens held", String(tk.length)), tile("Transactions sent", fl.disableMasterKey ? "Signed by another key" : a.Sequence > 5e6 ? "New style account" : X.num(a.Sequence, 0)), madeTile("xrp", me.made)]; },
				notes: [a.Domain ? "This account says it belongs to <b>" + esc(X.utf(a.Domain)) + "</b>. Anybody can write that, so check it on that website." : "", fl.requireDestinationTag ? "<b>Payments to it need a destination tag</b> (usual for exchanges). Without the right tag the money is not credited to you." : "", fl.globalFreeze ? "The tokens of this issuer are frozen." : ""].filter(Boolean),
				tokens: tk.map(function (l) { return { n: X.curName(l.currency), v: +l.balance, by: l.account, id: "xrp:" + l.currency + "." + l.account }; }) }; return me;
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
			var n = function (v) { return parseFloat(v) || 0; }, own = n(a.vesting_shares) * hp, rec = n(a.received_vesting_shares) * hp, giv = n(a.delegated_vesting_shares) * hp, rv = a.recovery_account, old = !(Date.parse(a.created + "Z") > 0), dol = k ? n(a[k + "_balance"]) : 0, sdol = k ? n(a["savings_" + k + "_balance"]) : 0;
			var me = { bal: n(a.balance), cur: C.sym, made: old ? { old: true } : undefined, total: function () { var p = S.price[C.sym], h = S.price[C.dol]; return p && p.usd ? X.usd((n(a.balance) + n(a.savings_balance) + own) * p.usd + (dol + sdol) * (h && h.usd || (c === "hive" ? 1 : 0))) : ""; },
				tiles: function () { return [k ? tile(C.dol, X.num(dol, 3), worth(dol, C.dol)) : "", tile(C.power + " (own)", X.num(own, 0) + " " + C.pw, worth(own, C.pw)), tile("Savings", X.num(n(a.savings_balance), 3) + " " + C.sym, k ? X.num(sdol, 3) + " " + C.dol : ""), tile("Lent to others / from others", X.num(giv, 0) + " / " + X.num(rec, 0) + " " + C.pw), old ? "" : tile("Account since", day(Date.parse(a.created + "Z"))), madeTile(c, me.made),
					rv == null ? "" : tile("Recovery account", rv ? link(c, "acct", rv) : "None chosen", rv === q ? "Itself, so nobody else can help" : rv ? "Can help get this account back after a theft" : "The top witness can help then"), tile("Posts and comments", X.num(a.post_count, 0))]; },
				notes: [n(a.vesting_withdraw_rate) > 0 && Date.parse(a.next_vesting_withdrawal + "Z") > Date.now() ? "A power down is running: about " + X.num(n(a.vesting_withdraw_rate) * hp, 0) + " " + C.sym + " a week." : ""].filter(Boolean),
				links: (c === "pixa" ? "CoinGecko lists no price for PIXA, so no dollar amounts are shown · " : "") + (c === "hive" ? '<a href="/hive-security?a=' + encodeURIComponent(q) + '">Who can sign for it?</a> · ' : "") + '<a href="' + POSTS[c][0] + encodeURIComponent(q) + '" target="_blank" rel="noopener">Posts on ' + POSTS[c][1] + '</a><br>Same name on: ' + X.NAMED.filter(function (x) { return x !== c; }).map(function (x) { return link(x, "acct", q, X.CH[x].name); }).join(" · ") + " (it can belong to somebody else there)" }; return me;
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
			(a.tokens && a.tokens.length ? '<details class="cx-small"><summary>Tokens in this account (' + a.tokens.length + ")</summary>" + '<dl class="cx-facts">' + a.tokens.slice(0, 60).map(function (t) { return "<dt>" + esc(t.n) + "</dt><dd>" + X.num(t.v, 6) + " · made by " + link("xrp", "acct", t.by) + (X.board(t.id) ? ' · <button type="button" class="cx-a" data-board="' + esc(t.id) + '">biggest holders</button>' : "") + "</dd>"; }).join("") + "</dl><p>Anybody can make a token with any name. Only the maker's address tells you if it is the real one.</p></details>" : "") +
			'<div class="cx-two' + (S.big ? " is-big" : "") + '"><div><h3>Where the money came from and went</h3><div id="cx-mapbox"></div></div><div><div class="cx-top"><h3 style="flex:1 1 auto">History</h3>' + (X.fam(c) === "hive" ? '<button type="button" class="cx-mini" data-act="money" aria-pressed="' + !S.all + '">Money</button><button type="button" class="cx-mini" data-act="all" aria-pressed="' + S.all + '">Everything</button>' : "") + '<button type="button" class="cx-mini" data-act="csv">⬇ CSV</button></div><ul class="cx-list" id="cx-rows"></ul><div id="cx-more"></div></div></div>';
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

	/* ---------- the picture: this account in the middle, its partners around it. Every circle can be dragged and stays there (for this visit); zoom, pan, reset ---------- */
	var G = {}, M = null, drag = null, pts = {}, pinch = null, MW = 460, MH = 400;
	function mst() { var k = S.cur.c + "/" + S.cur.q; return G[k] || (G[k] = { pos: {}, v: { k: 1, x: 0, y: 0 }, off: {} }); }
	function paintMap() {
		var b = $("cx-mapbox"); if (!b) return; var curs = X.mainCur(S.rows), cur = curs.indexOf(S.mapCur) >= 0 ? S.mapCur : curs[0]; M = null;
		if (!cur) { b.innerHTML = '<p class="cx-small">' + (S.cur.loading ? "" : "No payments to or from others in the history on show.") + "</p>"; return; }
		var st = mst(), P = X.partners(S.rows, cur, 10), cx = MW / 2, cy = MH / 2, max = Math.max.apply(null, P.map(function (p) { return Math.max(p.in, p.out); })), ti = 0, to = 0, L = "", N = "", f = document.activeElement, fk = f && b.contains(f) ? (f.dataset.i != null ? f.dataset.who : f.dataset.mz || f.dataset.moff) : null;
		S.rows.forEach(function (r) { if (r.cur === cur && r.other) { if (r.dir === "in") ti += r.amt; if (r.dir === "out") to += r.amt; } });
		M = { st: st, P: P, home: P.map(function (p, i) { var a = -Math.PI / 2 + i * 2 * Math.PI / P.length; return [cx + 165 * Math.cos(a), cy + 145 * Math.sin(a)]; }) };
		P.forEach(function (p, i) {
			var nm = name(S.cur.c, p.who), full = nm, both = p.in && p.out; if (nm.length > 17) nm = nm.slice(0, 15) + "…"; var t = (p.in ? "+" + X.num(p.in, p.in < 1 ? 4 : 2) : "") + (both ? " / " : "") + (p.out ? "−" + X.num(p.out, p.out < 1 ? 4 : 2) : "");
			["in", "out"].forEach(function (d) { if (!p[d] || st.off[d]) return; var w = 1.5 + 9 * Math.sqrt(p[d] / max), cl = d === "in" ? "fi" : "fo", at = ' data-l="' + i + ":" + d + '"'; L += '<path class="' + cl + '" stroke-width="' + w.toFixed(1) + '"' + at + ' style="opacity:.35"/><path class="fl ' + cl + '" stroke-width="' + Math.min(4, w).toFixed(1) + '"' + at + '/><path class="hit" stroke-width="' + Math.max(16, w).toFixed(1) + '"' + at + ' data-tip="' + tv(X.num(p[d], 8) + " " + cur) + "|" + tv(d === "in" ? "came from " + full : "went to " + full) + '"/>'; });
			var dim = !((p.in && !st.off.in) || (p.out && !st.off.out)); if (dim) return;
			N += '<g class="nd" tabindex="0" role="button" data-i="' + i + '" data-who="' + esc(p.who) + '" data-c="' + S.cur.c + '" data-k="acct" data-q="' + esc(p.who) + '" aria-label="Open ' + esc(full) + '. Arrow keys move it." data-tip="' + tv(t + " " + cur) + "|" + tv(full) + "|" + p.n + (p.n === 1 ? " payment" : " payments") + ". Tap to open, drag to move" + '"><circle class="hit" r="24"/><circle r="15"/><text y="5" text-anchor="middle">' + p.n + '</text><text class="nm" text-anchor="middle">' + esc(nm) + '</text><text class="m" text-anchor="middle">' + t + "</text></g>";
		});
		b.innerHTML = (curs.length > 1 ? '<div class="cx-pick" style="margin-top:0">' + curs.slice(0, 5).map(function (k) { return '<button type="button" class="cx-mini" data-cur="' + esc(k) + '" aria-pressed="' + (k === cur) + '">' + esc(k) + "</button>"; }).join("") + "</div>" : "") +
			'<div class="cx-mapw"><svg class="cx-map" viewBox="0 -14 ' + MW + " " + (MH + 22) + '" role="group" aria-label="Payments with other accounts"><g class="vp">' + L + N + '<g class="me" data-i="me"><circle r="34"/><text y="5" text-anchor="middle">' + esc(X.fam(S.cur.c) === "hive" && S.cur.q.length < 8 ? "@" + S.cur.q : "This") + '</text></g></g></svg></div><div class="cx-key"><button type="button" class="cx-mini" data-mz="in" aria-label="Zoom in">＋</button><button type="button" class="cx-mini" data-mz="out" aria-label="Zoom out">－</button><button type="button" class="cx-mini" data-mz="reset">Reset layout</button><button type="button" class="cx-mini" data-mz="big" aria-pressed="' + !!S.big + '">⤢ Bigger picture</button>' +
			[["in", "● came in: " + X.num(ti, 2)], ["out", "● went out: " + X.num(to, 2)]].map(function (x) { return '<button type="button" class="cx-mini is-' + x[0] + '" data-moff="' + x[0] + '" aria-pressed="' + !st.off[x[0]] + '" title="Show or hide these lines">' + x[1] + " " + esc(cur) + "</button>"; }).join("") + '</div><p class="cx-small">From the ' + S.rows.length + " entries loaded, the biggest partners first. The number in a circle is how many payments. <b>Tap a circle to follow the money, drag it to move it.</b> Zoom with the buttons, two fingers, or Ctrl and the mouse wheel; drag the empty space to look around.</p>";
		M.svg = b.querySelector("svg"); M.vp = b.querySelector(".vp"); P.forEach(function (p, i) { placeNode(i); }); placeNode("me"); view();
		if (fk) { var g = [].filter.call(b.querySelectorAll("[data-who],[data-mz],[data-moff]"), function (x) { return (x.dataset.who || x.dataset.mz || x.dataset.moff) === fk; })[0]; if (g) g.focus({ preventScroll: true }); }
	}
	function whoOf(i) { return i === "me" ? " me" : M.P[i].who; }
	function posOf(i) { return M.st.pos[whoOf(i)] || (i === "me" ? [MW / 2, MH / 2] : M.home[i]); }
	/* puts one circle and its lines (all lines for the middle one) in place without drawing anything new, so the flow keeps running */
	function placeNode(i) {
		var g = M.vp.querySelector('[data-i="' + i + '"]'), p = posOf(i), me = posOf("me"); if (g) g.setAttribute("transform", "translate(" + p[0].toFixed(1) + " " + p[1].toFixed(1) + ")");
		(i === "me" ? M.P.map(function (x, j) { return j; }) : [i]).forEach(function (j) {
			var q = posOf(j), n = M.vp.querySelector('.nd[data-i="' + j + '"]'), up = q[1] < me[1] - 30, dx = q[0] - me[0], dy = q[1] - me[1], l = Math.hypot(dx, dy) || 1, two = M.P[j].in && M.P[j].out && !M.st.off.in && !M.st.off.out;
			if (n) { n.querySelector(".nm").setAttribute("y", up ? -33 : 31); n.querySelector(".m").setAttribute("y", up ? -20 : 45); }
			["in", "out"].forEach(function (d) { var k = two ? (d === "in" ? 6 : -6) : 0, a = -dy / l * k, b = dx / l * k, A = (q[0] + a).toFixed(1) + " " + (q[1] + b).toFixed(1), B = (me[0] + a).toFixed(1) + " " + (me[1] + b).toFixed(1); [].forEach.call(M.vp.querySelectorAll('[data-l="' + j + ":" + d + '"]'), function (x) { x.setAttribute("d", d === "in" ? "M" + A + "L" + B : "M" + B + "L" + A); }); });
		});
	}
	function view() { var v = M.st.v; M.vp.setAttribute("transform", "translate(" + v.x.toFixed(2) + " " + v.y.toFixed(2) + ") scale(" + v.k.toFixed(4) + ")"); M.svg.classList.toggle("is-z", v.k !== 1 || v.x !== 0 || v.y !== 0); }
	function moveTo(i, x, y) { var v = M.st.v, lim = function (a, lo, hi) { return Math.max(lo, Math.min(hi, a)); }; M.st.pos[whoOf(i)] = [lim(x, (16 - v.x) / v.k, (MW - 16 - v.x) / v.k), lim(y, (4 - v.y) / v.k, (MH - 12 - v.y) / v.k)]; placeNode(i); }
	function svgPt(x, y) { var m = M.svg.getScreenCTM(); return m ? [(x - m.e) / m.a, (y - m.f) / m.d] : [0, 0]; }
	function zoom(f, x, y) { M.st.v = X.zoomAt(M.st.v, f, x == null ? MW / 2 : x, y == null ? MH / 2 : y); view(); }
	function two() { var k = Object.keys(pts); return k.length === 2 ? [pts[k[0]], pts[k[1]]] : null; }
	out.addEventListener("pointerdown", function (e) {
		if (!e.isPrimary && !Object.keys(pts).length) return; if (e.isPrimary) { pts = {}; pinch = null; } drag = null; if (!M || !e.target.closest(".cx-map") || e.button) return;
		pts[e.pointerId] = [e.clientX, e.clientY]; var t = two(), g = e.target.closest("[data-i]"), v = M.st.v;
		if (t) { pinch = { d: Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]) || 1, c: svgPt((t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2) }; drag = { moved: true }; return; }
		var p = svgPt(e.clientX, e.clientY), i = g ? g.dataset.i : null, o = g ? posOf(i) : null; drag = { id: e.pointerId, i: i, sx: e.clientX, sy: e.clientY, p: p, dx: o ? (p[0] - v.x) / v.k - o[0] : 0, dy: o ? (p[1] - v.y) / v.k - o[1] : 0, vx: v.x, vy: v.y, moved: false, touch: e.pointerType !== "mouse" };
	});
	out.addEventListener("pointermove", function (e) {
		if (!M || !pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY]; var t = two();
		if (pinch && t) { var d = Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]) || 1, c = svgPt((t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2), v = M.st.v; v = { k: v.k, x: v.x + c[0] - pinch.c[0], y: v.y + c[1] - pinch.c[1] }; M.st.v = X.zoomAt(v, d / pinch.d, c[0], c[1]); pinch = { d: d, c: c }; view(); return; }
		if (!drag || drag.id !== e.pointerId) return;
		if (!drag.moved) { if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (drag.touch ? 8 : 4)) return; drag.moved = true; try { M.svg.setPointerCapture(e.pointerId); } catch (x) {} M.svg.classList.add("is-drag"); }
		var p = svgPt(e.clientX, e.clientY), w = M.st.v; if (drag.i != null) moveTo(drag.i, (p[0] - w.x) / w.k - drag.dx, (p[1] - w.y) / w.k - drag.dy); else { M.st.v = { k: w.k, x: drag.vx + p[0] - drag.p[0], y: drag.vy + p[1] - drag.p[1] }; view(); }
	});
	function up(e) { delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null; if (M && M.svg) M.svg.classList.remove("is-drag"); if (drag && drag.moved) { var d = drag; setTimeout(function () { if (drag === d) drag = null; }, 60); } else drag = null; }
	window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
	/* the click that ends a drag opens nothing */
	out.addEventListener("click", function (e) { if (drag && drag.moved) { drag = null; e.stopPropagation(); e.preventDefault(); } }, true);
	out.addEventListener("touchmove", function (e) { if (drag && drag.moved && e.cancelable && e.target.closest(".cx-map")) e.preventDefault(); }, { passive: false });
	out.addEventListener("wheel", function (e) { if (!M || !(e.ctrlKey || e.metaKey) || !e.target.closest(".cx-map")) return; e.preventDefault(); var p = svgPt(e.clientX, e.clientY); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 120), p[0], p[1]); }, { passive: false });
	out.addEventListener("keydown", function (e) { var g = e.target.closest(".nd[data-i]"), a = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key]; if (!g || !a || !M) return; e.preventDefault(); var p = posOf(g.dataset.i); moveTo(g.dataset.i, p[0] + a[0], p[1] + a[1]); });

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
		var ks = Object.keys(kinds).sort(function (x, y) { return kinds[y] - kinds[x]; });
		out.innerHTML = head((c === "xrp" ? "Ledger " : "Block ") + X.num(h, 0), '<button type="button" class="cx-mini" data-c="' + c + '" data-k="block" data-q="' + (h - 1) + '"' + (h ? "" : " disabled") + '>‹ Before</button><button type="button" class="cx-mini" data-c="' + c + '" data-k="block" data-q="' + (h + 1) + '">After ›</button>') +
			(d.chains.length > 1 ? '<p class="cx-small">The same number on: ' + d.chains.filter(function (x) { return x !== c; }).map(function (x) { return link(x, "block", h, X.CH[x].name); }).join(" · ") + "</p>" : "") +
			'<dl class="cx-facts"><dt>Made</dt><dd>' + esc(new Date(b.t).toLocaleString()) + " (" + X.ago(b.t) + ")</dd><dt>Transactions</dt><dd><b>" + X.num(b.n, 0) + "</b></dd>" + b.f.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + x[1] + "</dd>"; }).join("") + "</dl>" +
			(ks.length > 1 ? '<h3>What is in it</h3><div id="cx-kinds"></div>' : "") +
			"<h3>" + (b.L.length < b.n && X.fam(c) === "btc" ? "The first " + b.L.length + " of them" : "All of them") + '</h3><div id="cx-blk"></div>' + (b.n ? "" : '<p class="cx-small">This one is empty.</p>');
		S.cur.off = S.cur.off || {}; S.cur.kinds = ks.map(function (k, i) { return { id: k, name: k, v: kinds[k], slot: i < 8 ? i + 1 : 0 }; }); paintKinds();
	}
	/* pie and bars of the kinds of transactions in a block; what is switched off also leaves the list */
	function paintKinds() {
		var K = S.cur.kinds, off = S.cur.off, all = K.reduce(function (a, k) { return a + k.v; }, 0), on = K.filter(function (k) { return !off[k.id]; }), n = on.reduce(function (a, k) { return a + k.v; }, 0), mx = K.length ? K[0].v : 1, box = $("cx-kinds");
		if (box) box.innerHTML = '<div class="cx-kinds">' + donut(on.map(function (k) { return { id: k.id, v: k.v, name: k.name, col: col(k.slot, "group"), tip: X.num(k.v, 0) + "|" + X.pct(k.v / all) + "|Tap to see only these" }; }), "data-konly", on.length === 1 ? on[0].id : "", X.num(n, 0), "of " + X.num(all, 0), "Pie chart of the kinds") +
			'<div><div class="cx-bars">' + K.map(function (k) { return '<button type="button" data-kind="' + esc(k.id) + '" aria-pressed="' + !off[k.id] + '" class="is-sw" data-tip="' + X.num(k.v, 0) + "|" + tv(k.name) + "|" + X.pct(k.v / all) + '"><span>' + esc(k.name) + '</span><em><i style="width:' + Math.max(0.6, 100 * k.v / mx).toFixed(1) + "%;background:" + col(k.slot, "group") + '"></i></em><b>' + X.num(k.v, 0) + "</b></button>"; }).join("") + '</div><p class="cx-small">Tap a slice to see only that kind, a bar to switch it off or on. The list below follows.' + (on.length < K.length ? ' <button type="button" class="cx-mini" data-konly="">Switch all on</button>' : "") + "</p></div></div>";
		var L = S.rows.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return !off[x.r.label]; });
		$("cx-blk").innerHTML = '<ul class="cx-list">' + L.slice(0, 100).map(function (x) { return rowHtml(x.r, x.i); }).join("") + "</ul>" + (L.length > 100 ? '<p class="cx-small">and ' + (L.length - 100) + " more</p>" : "") + (!L.length && S.rows.length ? '<p class="cx-small">Everything is switched off.</p>' : "");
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

	/* ---------- small box with the value of whatever is under the mouse, the finger or the keyboard focus: data-tip="value|name|more" ---------- */
	var app = $("cx-app"), tipEl = document.createElement("div"); tipEl.className = "cx-tip"; tipEl.hidden = true; tipEl.setAttribute("aria-hidden", "true"); app.appendChild(tipEl);
	function tipAt(el, x, y) {
		if (!el) { tipEl.hidden = true; return; } var p = el.getAttribute("data-tip").split("|"); tipEl.textContent = "";
		p.forEach(function (t, i) { if (!t) return; var s = document.createElement(i ? "span" : "b"); s.textContent = t; tipEl.appendChild(s); }); tipEl.hidden = false;
		var w = tipEl.offsetWidth, h = tipEl.offsetHeight, W = document.documentElement.clientWidth; tipEl.style.left = Math.max(6, Math.min(W - w - 6, x - w / 2)) + "px"; tipEl.style.top = (y - h - 16 < 6 ? y + 20 : y - h - 16) + "px";
	}
	function tv(s) { return esc(String(s).replace(/\|/g, "/")); }
	app.addEventListener("pointermove", function (e) { if (drag && drag.moved) return tipAt(null); tipAt(e.target.closest && e.target.closest("[data-tip]"), e.clientX, e.clientY); });
	app.addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") tipAt(e.target.closest("[data-tip]"), e.clientX, e.clientY); });
	app.addEventListener("pointerleave", function () { tipAt(null); }); window.addEventListener("scroll", function () { tipAt(null); }, { passive: true, capture: true });
	app.addEventListener("focusin", function (e) { var t = e.target.closest("[data-tip]"); if (!t || !t.matches(":focus-visible")) return tipAt(null); var r = t.getBoundingClientRect(); tipAt(t, r.left + r.width / 2, r.top + 12); }); app.addEventListener("focusout", function () { tipAt(null); });

	/* a ring of parts [{id, v, name, tip, col}] without the ones switched off; the part `sel` is lifted. big / small = the words in the middle */
	function donut(P, attr, sel, big, small, label) {
		var sum = P.reduce(function (a, p) { return a + p.v; }, 0), at = 0;
		return '<svg class="cx-pie" viewBox="0 0 300 300" role="group" aria-label="' + esc(label) + '">' + P.map(function (p) { var a = at, b = at += sum ? p.v / sum : 0, s = sel === p.id; return '<path d="' + X.arc(150, 150, s ? 146 : 138, 84, a, b) + '" style="fill:' + p.col + '" tabindex="0" role="button" ' + attr + '="' + esc(p.id) + '" aria-pressed="' + s + '" aria-label="' + tv(p.name + ", " + p.tip.replace(/\|/g, ", ")) + '" data-tip="' + tv(p.tip.split("|")[0]) + "|" + tv(p.name) + "|" + tv(p.tip.split("|").slice(1).join(" · ")) + '"/>'; }).join("") +
			'<text x="150" y="150" text-anchor="middle" class="b">' + esc(big) + '</text><text x="150" y="172" text-anchor="middle">' + esc(small) + "</text></svg>";
	}
	function col(slot, k) { return "var(--cs-" + (slot || { group: "g", staked: "s", rest: "r" }[k] || "g") + ")"; }

	/* ---------- leaderboards ---------- */
	var R = { id: "", c: "", d: null, off: {}, sel: "", q: "", key: "i", up: true, show: 25, bars: 20, busy: 0, err: 0, wait: false, tok: null }, rich = $("cx-rich"), rb = $("cx-rb"), PIE = 8;
	function api(q) { return get("/api/crypto-rich?" + q, null, 45000).then(function (d) { if (!d || d.v !== 1) throw new Error("bad answer"); return d; }); }
	function boardsOf(c) { return Object.keys(X.BOARDS).filter(function (k) { return X.BOARDS[k].c === c; }); }
	function paintRP() {
		$("cx-rc").innerHTML = Object.keys(X.CH).map(function (c) { return '<button type="button" class="cx-chip" data-rc="' + c + '" aria-pressed="' + (R.c === c) + '">' + X.CH[c].name + "</button>"; }).join("");
		var L = boardsOf(R.c); $("cx-rk").innerHTML = L.length > 1 || R.c === "xrp" ? L.map(function (k) { return '<button type="button" class="cx-mini" data-rk="' + k + '" aria-pressed="' + (R.id === k) + '">' + esc(X.BOARDS[k].name) + "</button>"; }).join("") : "";
		$("cx-rt").hidden = R.c !== "xrp"; if (R.c === "xrp") toks();
	}
	function toks() {
		var s = $("cx-rs"); if (R.tok) { var t = R.id.slice(4), n = R.tok.some(function (x) { return x[0] === t; }); s.value = n ? R.id : ""; return; } if (R.tokBusy) return; R.tokBusy = true;
		api("tokens=1").then(function (d) { R.tok = d.tokens; s.innerHTML = '<option value="">Pick a token (' + d.tokens.length + ")</option>" + d.tokens.map(function (t) { return '<option value="xrp:' + esc(t[0]) + '" data-search="' + esc(t[0].split(".")[1]) + '">' + esc(t[1] + (t[2] && t[2] !== t[1] ? " by " + t[2] : "") + " (" + X.num(t[3], 0) + " holders)") + "</option>"; }).join(""); if (window.MESSelect) MESSelect.enhance(s, { placeholder: "Search tokens or makers…", noun: "tokens" }); toks(); }, function () { R.tokBusy = false; s.innerHTML = '<option value="">The token list did not load</option>'; });
	}
	function richHash() { return "#top/" + encodeURIComponent(R.id || "blurt"); }
	function openBoard(id, how) {
		var B = X.board(id), my = ++R.busy; if (!B && !X.NOBOARD[id]) return; R.c = B ? B.c : id; R.err = 0; if (R.id !== id) { R.off = {}; R.sel = ""; R.q = ""; R.key = "i"; R.up = true; R.show = 25; } R.id = B ? id : ""; R.wait = !!B;
		if (how && !S.cur && location.hash !== richHash()) history.replaceState(null, "", location.pathname + location.search + richHash());
		paintRP(); if (!B) { R.d = null; rb.innerHTML = '<div class="cx-warn">' + esc(X.NOBOARD[id]) + "</div>"; return; }
		rb.classList.add("is-wait"); if (!R.d) rb.innerHTML = '<p class="cx-small"><span class="cx-spin"></span>Loading the list…' + (B.c === "pixa" ? " For Pixa all accounts of the chain are read, which can take 15 seconds." : "") + "</p>";
		api("b=" + encodeURIComponent(id)).then(function (d) { if (my !== R.busy) return; R.wait = false; R.d = d; paintRich(); }, function () { if (my !== R.busy) return; R.wait = false; R.d = null; rb.classList.remove("is-wait"); rb.innerHTML = '<div class="cx-warn"><b>This list did not load.</b> Its source did not answer, and we do not show old numbers instead.</div><button type="button" class="tu-btn" data-ra="again">Try again</button>'; });
	}
	function cur() { return R.d.cur; }
	function money(v) { return worth(v, cur(), (X.board(R.id) || {}).issuer); }
	function parts() { return X.parts(R.d, PIE).map(function (p) { var n = p.k === "acct" ? p.label || name(R.c, p.id) : p.k === "staked" ? "Staked" : p.k === "rest" ? "Everyone else" : "Holders " + p.from + " to " + p.to; return Object.assign(p, { name: n, col: p.id === "~1" ? "var(--cs-g2)" : col(p.slot, p.k), tip: X.pct(p.v / R.d.supply) + " of the supply|" + (p.k === "acct" ? "Number " + p.from + "|" : "") + X.num(p.v, 2) + " " + cur() }); }); }
	function canOpen(a) { var d = X.detect(a, R.c); return d.kind === "acct" && d.chains[0] === R.c; }
	function paintRich() {
		var d = R.d, B = X.board(R.id); if (!d || !B || R.wait) return; rb.classList.remove("is-wait");
		var C = X.conc(d), top = C.filter(function (c) { return c.n === 10; })[0] || C[C.length - 1];
		rb.innerHTML = '<div class="cx-top"><h3 class="cx-h">' + esc(B.issuer ? B.name + (d.maker && d.maker !== B.name ? " by " + d.maker : "") : B.name) + '</h3><span class="cx-top" style="margin:0"><button type="button" class="cx-mini" data-ra="link">🔗 Copy link</button><button type="button" class="cx-mini" data-ra="csv">⬇ CSV</button></span></div>' +
			(B.issuer ? '<p class="cx-small">Token made by ' + link("xrp", "acct", B.issuer) + "</p>" : "") +
			'<p class="cx-small">Data from <b>' + esc(new Date(d.at).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })) + "</b> (" + X.ago(Date.parse(d.at)) + ') · Source: <a href="' + esc(d.src.u) + '" target="_blank" rel="noopener">' + esc(d.src.n) + "</a>" + (d.note ? "<br>" + esc(d.note) : "") + "</p>" +
			'<div class="cx-tiles">' + tile(B.token ? "Coins given out" : /P$/.test(d.cur) && X.fam(R.c) === "hive" ? "Staked in all" : "Coins in existence", X.brief(d.supply) + " " + esc(d.cur), money(d.supply)) + (d.staked ? tile("Of them staked", X.pct(d.staked / d.supply), X.brief(d.staked) + " " + esc(d.cur)) : "") + tile("The first " + top.n + " hold", X.pct(top.p), X.brief(top.v) + " " + esc(d.cur)) + (d.total ? tile(R.c === "pixa" ? "Accounts on the chain" : "Accounts that hold some", X.num(d.total, 0)) : "") + tile("In this list", X.num(d.rows.length, 0)) + "</div>" +
			'<div class="cx-two"><div><h4>Who holds what part</h4><div id="cx-rpie"></div></div><div><div class="cx-top"><h4 style="flex:1 1 auto">The biggest holders</h4>' + [10, 20, 50].map(function (n) { return '<button type="button" class="cx-mini" data-rn="' + n + '" aria-pressed="' + (R.bars === n) + '">' + n + "</button>"; }).join("") + '</div><div id="cx-rbar"></div></div></div>' +
			'<h4>How much the first ones hold together</h4><p class="cx-small">Tap a column to see those holders in the table.</p><div class="cx-cols">' + C.map(function (c) { return '<button type="button" data-rshow="' + c.n + '" data-tip="' + tv(X.pct(c.p) + " of the supply") + "|" + (c.n === 1 ? "The biggest holder" : "The first " + X.num(c.n, 0) + " together") + "|" + tv(X.num(c.v, 0) + " " + d.cur) + '"><span class="cx-colb"><b>' + X.pct(c.p) + '</b><i style="height:' + (7 * Math.max(0.006, Math.min(1, c.p))).toFixed(3) + 'em"></i></span><small>' + (c.n === 1 ? "First" : "First " + X.num(c.n, 0)) + "</small></button>"; }).join("") + "</div>" +
			'<div class="cx-top" id="cx-rth"><h4 style="flex:1 1 8em">Leaderboard</h4><input class="tu-input cx-rq" id="cx-rq" type="search" placeholder="Search account or label" aria-label="Search in the leaderboard" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + esc(R.q) + '"></div><div id="cx-rtab"></div>';
		paintParts(); paintTab();
	}
	function paintParts() {
		var P = parts(), on = P.filter(function (p) { return !R.off[p.id]; }), sum = on.reduce(function (a, p) { return a + p.v; }, 0), s = P.filter(function (p) { return p.id === R.sel; })[0], i = R.d.rows.findIndex(function (r) { return r[0] === R.sel; }), h = "";
		if (i >= 0) { var r = R.d.rows[i]; h = "<b>Number " + (i + 1) + (r[2] ? ": " + esc(r[2]) : "") + '</b><br><span class="' + (X.fam(R.c) === "hive" ? "" : "cx-mono") + '">' + esc(X.fam(R.c) === "hive" ? "@" + r[0] : r[0]) + "</span><br>" + X.num(r[1], 2) + " " + esc(cur()) + ", " + X.pct(r[1] / R.d.supply) + " of the supply" + (money(r[1]) ? ", about " + money(r[1]) : "") + (r[3] ? ". Of it locked in escrow: " + X.num(r[3], 0) : "") + (canOpen(r[0]) ? '<br><button type="button" class="cx-mini" data-ro="' + esc(r[0]) + '">Open this account</button>' : ""); }
		else if (s) h = "<b>" + esc(s.name) + "</b><br>" + X.num(s.v, 0) + " " + esc(cur()) + ", " + X.pct(s.v / R.d.supply) + " of the supply" + (s.k === "staked" ? ". These coins are locked as " + esc(X.CH[R.c].power) + ", which has its own leaderboard." : s.k === "rest" ? ". All the accounts that are not in this list." : "");
		$("cx-rpie").innerHTML = donut(on, "data-rp", R.sel, X.pct(sum / R.d.supply), "of the supply", "Pie chart of the holders") + '<div class="cx-sel" aria-live="polite">' + h + '</div><ul class="cx-leg">' + P.map(function (p) { return '<li><button type="button" data-roff="' + esc(p.id) + '" aria-pressed="' + !R.off[p.id] + '" title="' + (R.off[p.id] ? "Show" : "Hide") + ' this part"><i style="background:' + p.col + '"></i><span>' + esc(p.name) + "</span><b>" + X.pct(p.v / R.d.supply) + "</b></button></li>"; }).join("") + '</ul><p class="cx-small">Tap a slice for details. Tap a name to switch it off or on, in the bars too.' + (Object.keys(R.off).length ? ' <button type="button" class="cx-mini" data-ra="allon">Switch all on</button>' : "") + "</p>";
		var L = R.d.rows.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return !R.off[x.r[0]]; }).slice(0, R.bars), mx = L.length ? L[0].r[1] : 1;
		$("cx-rbar").innerHTML = '<div class="cx-bars">' + L.map(function (x) { var r = x.r, sh = X.pct(r[1] / R.d.supply); return '<button type="button" data-rp="' + esc(r[0]) + '" aria-pressed="' + (R.sel === r[0]) + '" data-tip="' + tv(X.num(r[1], 2) + " " + cur()) + "|" + tv(r[2] || name(R.c, r[0])) + "|Number " + (x.i + 1) + ", " + sh + ' of the supply"><span>' + (x.i + 1) + ". " + esc(r[2] || name(R.c, r[0])) + '</span><em><i style="width:' + Math.max(0.4, 100 * r[1] / mx).toFixed(2) + "%;background:" + col(x.i < PIE ? x.i + 1 : 0, "group") + '"></i></em><b>' + X.brief(r[1]) + "</b></button>"; }).join("") + "</div>";
	}
	var KEYS = [["i", "Rank"], ["a", "Account"], ["l", "Label"], ["v", "Balance"], ["s", "Share"]];
	function paintTab() {
		var L = X.rank(R.d.rows, R.q, R.key === "v" || R.key === "s" ? "i" : R.key, R.up), hive = X.fam(R.c) === "hive";
		$("cx-rtab").innerHTML = (L.length ? '<table class="cx-rich"><thead><tr>' + KEYS.map(function (k) { var on = R.key === k[0], up = k[0] === "v" || k[0] === "s" ? !R.up : R.up; return '<th scope="col" class="k-' + k[0] + '" aria-sort="' + (on ? (up ? "ascending" : "descending") : "none") + '"><button type="button" data-rsort="' + k[0] + '">' + k[1] + '<i aria-hidden="true">' + (on ? (up ? " ▲" : " ▼") : " ↕") + "</i></button></th>"; }).join("") + "</tr></thead><tbody>" + L.slice(0, R.show).map(function (x) { var o = canOpen(x.a), t = hive ? "@" + x.a : x.a, w = money(x.v); return "<tr" + (o ? ' data-ro="' + esc(x.a) + '"' : "") + (R.sel === x.a ? ' class="is-sel"' : "") + '><td class="k-i">' + (x.i + 1) + '</td><td class="k-a">' + (o ? '<button type="button" class="cx-a' + (hive ? "" : " cx-mono") + '" title="' + esc(x.a) + '">' : '<span class="cx-mono" title="' + esc(x.a) + '">') + '<span class="full">' + esc(t) + '</span><span class="brf">' + esc(hive ? t : X.short(x.a)) + "</span>" + (o ? "</button>" : "</span>") + (x.l ? '<small class="brf">' + esc(x.l) + "</small>" : "") + '</td><td class="k-l">' + esc(x.l) + '</td><td class="k-v"><span class="full">' + X.num(x.v, x.v >= 1000 ? 0 : 3) + '</span><span class="brf">' + X.brief(x.v) + "</span>" + (w ? '<small><span class="full">' + w + '</span><span class="brf">' + (/^\$/.test(w) ? "$" + X.brief(+w.replace(/[$,]/g, "")) : w) + "</span></small>" : "") + '</td><td class="k-s">' + X.pct(x.v / R.d.supply) + "</td></tr>"; }).join("") + "</tbody></table>" : '<p class="cx-small">Nobody in this list matches. It has the ' + X.num(R.d.rows.length, 0) + " biggest holders only; look up any other account at the top of the page.</p>") +
			(L.length ? '<p class="cx-small">Showing ' + X.num(Math.min(R.show, L.length), 0) + " of " + X.num(L.length, 0) + (R.q ? " that match" : "") + ". Tap a row to open that account.</p>" : "") + (L.length > R.show ? '<button type="button" class="tu-btn" data-ra="more">Show ' + Math.min(100, L.length - R.show) + " more</button>" : "");
	}
	/* redraw and keep the keyboard where it was */
	function keep(attr, val, fn) { fn(); var e = [].filter.call(rich.querySelectorAll("[" + attr + "]"), function (x) { return x.getAttribute(attr) === val; })[0]; if (e) e.focus({ preventScroll: true }); }
	function richAct(e) {
		var b = e.target.closest("[data-ro],[data-rc],[data-rk],[data-ra],[data-rn],[data-rshow],[data-roff],[data-rp],[data-rsort],[data-k]"); if (!b) return; var D = b.dataset;
		if (D.k) return look(D.q, D.c, D.k);
		if (D.ro) { if (String(getSelection() || "") && !e.target.closest("button")) return; if (!S.cur) history.replaceState(null, "", location.pathname + location.search + richHash()); return look(D.ro, R.c, "acct"); }
		if (D.rc) return keep("data-rc", D.rc, function () { openBoard(boardsOf(D.rc)[0] || D.rc, 1); });
		if (D.rk) return keep("data-rk", D.rk, function () { openBoard(D.rk, 1); });
		if (D.rn) return keep("data-rn", D.rn, function () { R.bars = +D.rn; paintRich(); });
		if (D.rshow) { R.show = +D.rshow; R.q = ""; R.key = "i"; R.up = true; $("cx-rq").value = ""; paintTab(); $("cx-rth").scrollIntoView({ block: "start" }); return; }
		if (D.roff) return keep("data-roff", D.roff, function () { if (R.off[D.roff]) delete R.off[D.roff]; else R.off[D.roff] = 1; if (R.sel === D.roff) R.sel = ""; paintParts(); });
		if (D.rp) return keep("data-rp", D.rp, function () { R.sel = R.sel === D.rp ? "" : D.rp; paintParts(); paintTab(); });
		if (D.rsort) return keep("data-rsort", D.rsort, function () { if (R.key === D.rsort) R.up = !R.up; else { R.key = D.rsort; R.up = true; } paintTab(); });
		if (D.ra === "again") openBoard(R.id); else if (D.ra === "more") { R.show += 100; paintTab(); } else if (D.ra === "allon") { R.off = {}; paintParts(); }
		else if (D.ra === "link") copy("https://mes.fm/crypto-explorer" + richHash()); else if (D.ra === "csv") save(X.richCsv(R.d), "holders-" + R.d.cur + ".csv", "Saved the " + R.d.rows.length + " biggest holders");
	}
	function copy(u) { (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast("Link copied"); }, function () { toast("Copy the address of this page to share it"); }); }
	function save(text, file, msg) { var l = document.createElement("a"); l.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" })); l.download = file; l.click(); setTimeout(function () { URL.revokeObjectURL(l.href); }, 5000); toast(msg); }
	rich.addEventListener("click", richAct); rich.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.closest("path[data-rp]")) { e.preventDefault(); richAct(e); } });
	rich.addEventListener("input", function (e) { if (e.target.id === "cx-rq") { R.q = e.target.value; paintTab(); } }); $("cx-rs").addEventListener("change", function () { if (this.value && this.value !== R.id) openBoard(this.value, 1); });
	/* the first list is asked for only when the card comes on screen */
	function firstBoard() { if (!R.c) openBoard(boardsOf(S.pick)[0] || (S.pick && X.NOBOARD[S.pick] ? S.pick : "xrp:XRP")); }
	if (window.IntersectionObserver) new IntersectionObserver(function (e, o) { if (e[e.length - 1].isIntersecting) { o.disconnect(); firstBoard(); } }, { rootMargin: "300px" }).observe(rich); else firstBoard();

	/* ---------- clicks ---------- */
	$("cx-form").addEventListener("submit", function (e) { e.preventDefault(); look($("cx-in").value); });
	$("cx-pick").addEventListener("click", function (e) { var b = e.target.closest("[data-pick]"); if (b) { S.pick = b.dataset.pick; paintPick(); if ($("cx-in").value.trim() && S.cur && S.cur.kind === "block" && S.pick) look($("cx-in").value); } });
	$("cx-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-star],[data-ex]"); if (!b) return; var s = b.dataset.star != null ? S.stars[+b.dataset.star] : EX[+b.dataset.ex]; look(s.q, s.c, s.k || "acct"); });
	function act(e) {
		var b = e.target.closest("[data-act],[data-row],[data-k],[data-cur],[data-mz],[data-moff],[data-kind],[data-konly],[data-board]"); if (!b) return; var a = b.dataset.act, D = b.dataset;
		if (D.board) { openBoard(D.board); rich.scrollIntoView({ block: "start" }); return; }
		if (D.mz) { if (!M) return; if (D.mz === "reset") { M.st.pos = {}; M.st.v = { k: 1, x: 0, y: 0 }; paintMap(); } else if (D.mz === "big") { S.big = !S.big; $("cx-mapbox").closest(".cx-two").classList.toggle("is-big", S.big); paintMap(); } else zoom(D.mz === "in" ? 1.35 : 1 / 1.35); return; }
		if (D.moff) { var mo = M.st.off; if (mo[D.moff]) delete mo[D.moff]; else mo[D.moff] = 1; paintMap(); return; }
		if (D.kind != null || D.konly != null) { var ko = S.cur.off, sel = D.kind != null ? '[data-kind="' : '[data-konly="', id = D.kind != null ? D.kind : D.konly; if (D.kind != null) { if (ko[id]) delete ko[id]; else ko[id] = 1; } else { var one = S.cur.kinds.filter(function (k) { return !ko[k.id]; }); S.cur.off = {}; if (id && !(one.length === 1 && one[0].id === id)) S.cur.kinds.forEach(function (k) { if (k.id !== id) S.cur.off[k.id] = 1; }); } paintKinds(); var kf = $("cx-kinds").querySelector(sel + CSS.escape(id) + '"]'); if (kf) kf.focus({ preventScroll: true }); return; }
		if (b.dataset.k) { look(b.dataset.q, b.dataset.c, b.dataset.k); return; }
		if (b.dataset.cur) { S.mapCur = b.dataset.cur; paintMap(); return; }
		if (b.dataset.row != null) { var r = S.rows[+b.dataset.row]; if (r && r.id) look(r.id, r.chain, "tx"); return; }
		if (a === "again") open(S.cur.d, S.cur.i, 1);
		else if (a === "more") more(S.busy);
		else if (a === "money" || a === "all") { S.all = a === "all"; S.rows = []; S.more = null; S.busy++; paintAcct(); more(S.busy); }
		else if (a === "link") copy("https://mes.fm/crypto-explorer" + location.hash);
		else if (a === "star") { var i = starred(); if (i >= 0) S.stars.splice(i, 1); else S.stars.unshift({ c: S.cur.c, q: S.cur.q }); try { localStorage.setItem("mes-crypto-explorer:stars", JSON.stringify(S.stars.slice(0, 30))); } catch (x) {} toast(i >= 0 ? "Removed" : "Saved above, on this device"); paintChips(); paintAcct(); }
		else if (a === "csv") { if (!S.rows.length) return; save(X.csv(S.rows), S.cur.c + "-" + S.cur.q + ".csv", "Saved the " + S.rows.length + " entries on show"); }
	}
	out.addEventListener("click", act); $("cx-lanes").addEventListener("click", act);
	out.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.closest("g[data-k], path[data-konly]")) { e.preventDefault(); act(e); } });
	function fromHash(first) {
		var tb = location.hash.match(/^#top\/(.+)$/), ti = ""; if (tb) { try { ti = decodeURIComponent(tb[1]); } catch (e) {} if (X.board(ti) || X.NOBOARD[ti]) { S.busy++; S.cur = null; M = null; out.hidden = true; $("cx-in").value = ""; if (R.id !== ti || !R.d) openBoard(ti); rich.scrollIntoView({ block: "start" }); return; } }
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
	window.MESCXApp = { S: S, R: R, G: G, look: look, openBoard: openBoard, LV: LV };
}());
