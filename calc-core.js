/* Vaultline Digital - shared calculator math (UMD-ish, browser + node).
   Single source of truth for the free hub and the per-calculator landing pages.
   Every function is pure: inputs in, numbers out. No DOM, no network. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.VaultCalc = factory(); }
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function solar(o) {
    var bill = o.bill, kw = o.kw, cpw = o.cpw, fed = o.fed, st = o.state,
        esc = o.esc, deg = o.deg, life = o.life;
    var gross = kw * 1000 * cpw, credit = gross * fed, net = gross - credit - st;
    var prod = kw * 1400, sav = Math.min(prod, bill * 12 / 0.16) * 0.16;
    var g = (1 + esc) * (1 - deg);
    var tot = (g === 1) ? sav * life : sav * ((Math.pow(g, life) - 1) / (g - 1));
    return {
      gross: gross, net: net, sav: sav,
      pb: sav > 0 ? net / sav : null,
      tot: tot,
      roi: net > 0 ? (tot - net) / net * 100 : null
    };
  }

  function ev(o) {
    var price = o.price, inc = o.inc, eff = o.eff, hr = o.hr, hl = o.hl,
        equip = o.equip, hp = o.hp, pr = o.pr, pl = 0.08,
        gp = o.gp, mpg = o.mpg, gasp = o.gasp, miles = o.miles, hold = o.hold,
        evr = o.evr, gr = o.gr, ins = o.ins, reg = o.reg, maint = o.maint;
    var net = Math.max(0, price - inc), gap = net - gp;
    var hm = miles * hp, pm = miles * (1 - hp);
    var evpm = miles > 0 && eff > 0 ? ((hm / eff * (1 + hl) * hr) + (pm / eff * (1 + pl) * pr) + equip / hold) / miles : 0;
    var add = miles > 0 ? (ins + reg - maint) / miles : 0;
    var gaspm = mpg > 0 ? gasp / mpg : 0;
    var savpm = gaspm - (evpm + add);
    var be = savpm > 0 ? gap / savpm : 0;
    var evtot = evpm * miles * hold + add * miles * hold + (net - price * evr);
    var gastot = gaspm * miles * hold + (gp - gp * gr);
    return { evpm: evpm, gaspm: gaspm, gap: gap, savpm: savpm, be: be, evtot: evtot, gastot: gastot };
  }

  function rental(o) {
    var price = o.price, dp = o.dp, close = o.close, rehab = o.rehab, rate = o.rate,
        term = o.term, rent = o.rent, vac = o.vac, tax = o.tax, ins = o.ins,
        maint = o.maint, mgmt = o.mgmt, hold = o.hold, rg = o.rg, ap = o.ap, sc = o.sc;
    var down = price * dp, loan = price - down, cash = down + close + rehab;
    var r = rate / 12, n = term * 12;
    var pay = loan <= 0 ? 0 : (r === 0 ? loan / n : loan * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1));
    var gross = rent * 12, vl = rent * 12 * vac;
    var opex = tax + ins + maint + mgmt * rent * 12 * (1 - vac);
    var noi = gross - vl - opex;
    var cap = (price + close + rehab) > 0 ? noi / (price + close + rehab) : 0;
    var cf = noi - pay * 12, coc = cash > 0 ? cf / cash : 0;
    var val = price * Math.pow(1 + ap, hold);
    var k = Math.min(hold, term) * 12;
    var bal = loan <= 0 ? 0 : loan * (Math.pow(1 + r, n) - Math.pow(1 + r, k)) / (Math.pow(1 + r, n) - 1);
    var proceeds = val * (1 - sc) - bal;
    var cum = noi * (rg === 0 ? hold : (Math.pow(1 + rg, hold) - 1) / rg) - pay * 12 * hold;
    var profit = proceeds + cum - cash;
    return { cash: cash, pay: pay, noi: noi, cap: cap * 100, cf: cf / 12, coc: coc * 100, profit: profit, ret: cash > 0 ? profit / cash * 100 : null };
  }

  var BR = {
    Single: [12400, 50400, 105700, 201775, 256225, 640600],
    MFJ: [24800, 100800, 211400, 403550, 512450, 768700],
    HoH: [17700, 67450, 105700, 201750, 256200, 640600],
    MFS: [12400, 50400, 105700, 201775, 256225, 384350]
  };
  var RATES = [0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
  var STD = { Single: 16100, MFJ: 32200, HoH: 24150, MFS: 16100 };
  var ADDSTD_THRESH = { Single: 200000, MFJ: 250000, HoH: 200000, MFS: 125000 };

  function bracketTax(ti, status) {
    var b = BR[status], tax = 0, prev = 0;
    for (var i = 0; i < 7; i++) {
      var inc = RATES[i] - (i ? RATES[i - 1] : 0);
      tax += inc * Math.max(ti - prev, 0);
      if (i < 6) prev = b[i];
    }
    return Math.max(tax, 0);
  }

  /* 2026 Schedule 1-A additional deductions, same line math as the paid workbook:
     tips cap $25,000 (phaseout -$100 per $1,000 MAGI over $150k / $300k MFJ, rounded down),
     overtime cap $12,500 / $25,000 MFJ (same phaseout), car loan interest cap $10,000
     (phaseout -$200 per $1,000 over $100k / $200k MFJ, rounded up), senior $6,000 per
     qualifying person (phaseout 6% of MAGI over $75k / $150k). MFS gets none of the
     tips, overtime or senior deduction. */
  function s1a(o) {
    var status = o.status, magi = o.magi, tips = o.tips, ot = o.ot, car = o.car;
    var mfj = status === "MFJ", mfs = status === "MFS";
    var thr = mfj ? 300000 : 150000;
    var red = (!mfs && magi > thr) ? 100 * Math.floor((magi - thr) / 1000) : 0;
    if (mfs) red = 0;
    var tipsCap = mfs ? 0 : Math.min(tips, 25000);
    var tipsD = mfs ? 0 : Math.max(0, tipsCap - red);
    var otCap = mfs ? 0 : Math.min(ot, mfj ? 25000 : 12500);
    var otD = mfs ? 0 : Math.max(0, otCap - red);
    var carCap = Math.min(car, 10000);
    var cthr = mfj ? 200000 : 100000;
    var cred = magi <= cthr ? 0 : 200 * Math.ceil((magi - cthr) / 1000);
    var carD = Math.max(0, carCap - cred);
    var nSen = (o.senSelf === "yes" ? 1 : 0) + ((mfj && o.senSpouse === "yes") ? 1 : 0);
    var sth = mfj ? 150000 : 75000;
    var sRed = (!mfs && magi > sth) ? 0.06 * (magi - sth) : 0;
    var senD = mfs ? 0 : nSen * Math.max(0, 6000 - sRed);
    var total = tipsD + otD + carD + senD;
    var std = STD[status];
    var tiB = Math.max(0, magi - std);
    var tiA = Math.max(0, tiB - total);
    var tb = bracketTax(tiB, status);
    var ta = bracketTax(tiA, status);
    return { tips: tipsD, ot: otD, car: carD, sen: senD, total: total,
             tiB: tiB, tiA: tiA, taxB: tb, taxA: ta, saved: tb - ta };
  }

  /* 2026 QBI deduction (IRC 199A), same line math as the paid workbook:
     20% of QBI, threshold $201,750 ($201,775 MFS, $403,500 MFJ), phase-in range
     $75,000 ($150,000 MFJ), W-2 wage/UBIA limitation max(50% wages, 25% wages +
     2.5% UBIA), SSTB applicable percentage = 1 - excess/range, 20% of taxable
     income minus net capital gain cap, $400 minimum when active QBI >= $1,000. */
  function qbi(o) {
    var st = o.status, ti = o.ti, q = o.qbi, w2 = o.w2, ub = o.ubia, ncg = o.ncg, reit = o.reit || 0;
    var thr = st === "MFJ" ? 403500 : (st === "MFS" ? 201775 : 201750);
    var rng = st === "MFJ" ? 150000 : 75000;
    var excess = Math.max(0, ti - thr);
    var phase = rng <= 0 ? 0 : Math.min(1, excess / rng);
    var app = o.sstb === "yes" ? Math.max(0, 1 - phase) : 1;
    var aq = q * app, aw = w2 * app, au = ub * app;
    var p20 = Math.max(0, 0.2 * aq);
    var lim = Math.max(0.5 * aw, 0.25 * aw + 0.025 * au);
    var comp;
    if (ti <= thr) comp = p20;
    else if (phase >= 1) comp = Math.min(p20, lim);
    else if (lim < p20) comp = p20 - (p20 - lim) * phase;
    else comp = p20;
    var reitC = 0.2 * Math.max(0, reit);
    var combined = comp + reitC;
    var incLim = 0.2 * Math.max(0, ti - ncg);
    var beforeMin = Math.min(combined, incLim);
    var elig = (o.mp === "yes" && q >= 1000);
    var total = elig ? Math.max(beforeMin, 400) : beforeMin;
    var tiAfter = Math.max(0, ti - total);
    var taxB = bracketTax(ti, st), taxA = bracketTax(tiAfter, st);
    return { thr: thr, rng: rng, phase: phase, app: app, lim: lim, comp: comp,
             combined: combined, incLim: incLim, beforeMin: beforeMin,
             total: total, taxB: taxB, taxA: taxA, saved: taxB - taxA, tiAfter: tiAfter };
  }

  function takeHome(o) {
    var st = o.status, wages = o.wages, k401 = o.k401, hsa = o.hsa, se = o.se,
        other = o.other, item = o.item, stater = o.state, kids = o.kids, per = o.per;
    var b = BR[st];
    var std = STD[st], ded = Math.max(std, item);
    var ne = se * 0.9235;
    var seSS = 0.124 * Math.min(ne, Math.max(0, 184500 - Math.min(wages, 184500)));
    var seMed = 0.029 * ne;
    var addThr = ADDSTD_THRESH[st];
    var addAll = Math.max(0, wages + ne - addThr);
    var addW = Math.max(0, wages - addThr);
    var addSE = Math.max(0, addAll - addW);
    var seTot = seSS + seMed + addSE;
    var halfSE = (seSS + seMed) / 2;
    var agi = wages - k401 - hsa + other + se - halfSE;
    var ti = Math.max(0, agi - ded);
    var tax = 0, prev = 0;
    for (var i = 0; i < 7; i++) {
      var inc = RATES[i] - (i ? RATES[i - 1] : 0);
      tax += inc * Math.max(ti - prev, 0);
      if (i < 6) prev = b[i];
    }
    tax = Math.max(tax, 0);
    var ctcAllowed = kids * 2200;
    var ctcThr = (st === "MFJ") ? 400000 : 200000;
    var ctcPhase = agi <= ctcThr ? 0 : 50 * Math.ceil((agi - ctcThr) / 1000);
    var ctcApplied = Math.min(tax, Math.max(0, ctcAllowed - ctcPhase));
    var actc = Math.min(1700 * kids, 0.15 * Math.max(0, wages + se * 0.9235 - 2500), Math.max(0, ctcAllowed - ctcPhase - ctcApplied));
    var fedAfter = tax - ctcApplied - actc;
    var ssTax = 0.062 * Math.min(wages, 184500);
    var medTax = 0.0145 * wages + addW;
    var stateTax = stater * agi;
    var totalTax = Math.max(0, fedAfter) + ssTax + medTax + seTot + stateTax;
    var takeYear = wages - k401 - hsa + other - Math.max(0, fedAfter) - ssTax - medTax - stateTax;
    return {
      fed: fedAfter, fica: ssTax + medTax, total: totalTax,
      rate: agi > 0 ? tax / agi * 100 : 0,
      hasAgi: agi > 0,
      year: takeYear, check: per > 0 ? takeYear / per : null
    };
  }


  /* 2026 estimated tax + Form 2210 underpayment penalty, same line math as the
     paid workbook: 1040-ES safe harbor (90% of 2026 tax, or 66 2/3% farmers;
     100% / 110% prior-year), $1,000 floor, the four 2026 due dates, payment
     crediting in due-date order, the 2026 quarterly underpayment rates by day
     count (6% Q2, 7% Q3, 7% Q4, 8% Q1 2027) and the Schedule AI annualized
     income method (4 / 2.4 / 1.5 / 1; 22.5 / 45 / 67.5 / 90%; prorated SS
     limits 46,125 / 76,875 / 123,000 / 184,500). */
  function estTax(o) {
    var st = o.status;
    var wages = Math.max(0, o.wages || 0), se = Math.max(0, o.se || 0), other = o.other || 0;
    var ne = se * 0.9235;
    var wUnderBase = Math.min(wages, 184500);
    var seSS = 0.124 * Math.min(ne, Math.max(0, 184500 - wUnderBase));
    var seMed = 0.029 * ne;
    var seTax = seSS + seMed, halfSE = seTax / 2;
    var agi = wages + se + other - halfSE;
    var std = STD[st];
    var ti = Math.max(0, agi - std);
    var taxBefore = bracketTax(ti, st);
    var credits = Math.max(0, o.credits || 0);
    var taxAfter = Math.max(0, taxBefore - credits);
    var addThr = st === "MFJ" ? 250000 : (st === "MFS" ? 125000 : 200000);
    var addMed = 0.009 * Math.max(0, wages + ne - addThr);
    var totalTax = taxAfter + seTax + addMed;
    var farmer = o.farmer === "yes";
    var agi2025 = o.agi2025 || 0, tax2025 = o.tax2025 || 0;
    var h90 = farmer ? (2 / 3) * totalTax : 0.9 * totalTax;
    var prior = farmer ? tax2025 : (agi2025 > (st === "MFS" ? 75000 : 150000) ? 1.1 * tax2025 : tax2025);
    var req = Math.min(h90, prior);
    var inst = req / 4;
    var withheld = Math.max(0, o.withheld || 0);
    var dueAfterWh = Math.max(0, req - withheld);
    var status;
    if (Math.max(0, totalTax - withheld) < 1000) status = "no-penalty-under-1000";
    else if (withheld >= req) status = "safe-harbor-met";
    else status = "payments-needed";

    /* Penalty 2210 sheet */
    var p4 = Math.max(0, taxAfter + seTax + addMed - 0);
    var p5 = farmer ? (2 / 3) * p4 : 0.9 * p4;
    var p9 = Math.min(p5, prior);
    var ai = o.ai ? o.ai : null;
    var ai27 = null;
    if (ai) ai27 = scheduleAI(ai, st, p9);
    var meth = o.method === "annualized" && ai27 ? "annualized" : "regular";
    var due = [0, 0, 0, 0];
    for (var c = 0; c < 4; c++) {
      due[c] = meth === "regular" ? 0.25 * p9 : ai27[c];
    }
    var paid = o.paid || [0, 0, 0, 0];
    var DUE = ["2026-04-15", "2026-06-15", "2026-09-15", "2027-01-15"];
    var payDates = o.payDates || ["2027-04-15", "2027-04-15", "2027-04-15", "2027-04-15"];
    var l12 = [0, 0, 0, 0], l13 = [0, 0, 0, 0], l14 = [0, 0, 0, 0], l15 = [0, 0, 0, 0];
    var l16 = [0, 0, 0, 0], l17 = [0, 0, 0, 0], l18 = [0, 0, 0, 0], l11 = [0, 0, 0, 0];
    for (var c = 0; c < 4; c++) l11[c] = Math.max(0, paid[c] || 0);
    for (c = 0; c < 4; c++) {
      l12[c] = c === 0 ? 0 : l18[c - 1];
      l13[c] = l11[c] + l12[c];
      l14[c] = c === 0 ? 0 : l16[c - 1] + l17[c - 1];
      l15[c] = c === 0 ? l11[c] : Math.max(0, l13[c] - l14[c]);
      l16[c] = (l15[c] === 0) ? (l13[c] - l14[c]) : 0;
      l17[c] = (due[c] >= l15[c]) ? (due[c] - l15[c]) : 0;
      l18[c] = (l15[c] > due[c]) ? (l15[c] - due[c]) : 0;
    }
    var penBy = [0, 0, 0, 0], pen = 0;
    for (c = 0; c < 4; c++) {
      var cap = Math.min(days(payDates[c]), days("2027-04-15"));
      var d6 = Math.max(0, Math.min(cap, days("2026-06-30")) - Math.max(days(DUE[c]), days("2026-04-01")));
      var d7 = Math.max(0, Math.min(cap, days("2026-12-31")) - Math.max(days(DUE[c]), days("2026-07-01")));
      var d8 = Math.max(0, Math.min(cap, days("2027-04-15")) - Math.max(days(DUE[c]), days("2027-01-01")));
      penBy[c] = l17[c] * ((0.06 / 365) * d6 + (0.07 / 365) * d7 + (0.08 / 365) * d8);
      pen += penBy[c];
    }
    return {
      seTax: seTax, halfSE: halfSE, agi: agi, ti: ti, taxBefore: taxBefore,
      taxAfter: taxAfter, addMed: addMed, totalTax: totalTax, h90: h90,
      prior: prior, req: req, inst: inst, dueAfterWh: dueAfterWh, status: status,
      p4: p4, p5: p5, p9: p9, due: due, und: l17, over: l18, penBy: penBy,
      penTotal: pen, ai27: ai27, method: meth
    };
  }

  function days(iso) {
    var p = iso.split("-");
    return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000;
  }

  /* 2026 Schedule AI (annualized income installment method), draft Form 2210.
     Returns line 27 for each of the four cumulative columns. */
  function scheduleAI(ai, st, p9) {
    var ann = [4, 2.4, 1.5, 1], app = [0.225, 0.45, 0.675, 0.9];
    var ssLim = [46125, 76875, 123000, 184500];
    var wf = [0.496, 0.2976, 0.186, 0.124], mf = [0.116, 0.0696, 0.0435, 0.029];
    var out = [0, 0, 0, 0], prev26 = 0, prev27 = 0, sum27 = 0;
    for (var c = 0; c < 4; c++) {
      var agiP = ai.agi[c] || 0, itemP = ai.item[c] || 0;
      var l3 = agiP * ann[c];
      var l6 = itemP * ann[c];
      var l7 = STD[st];
      var l8 = Math.max(l6, l7);
      var l9a = ai.qbi[c] || 0, l9b = ai.addDed[c] || 0;
      var l10 = l8 + l9a + l9b;
      var l13 = Math.max(0, l3 - l10);
      var l14 = bracketTax(l13, st);
      var l15 = wf[c] * Math.min(ai.seNet[c] || 0, Math.max(0, ssLim[c] - (ai.wages[c] || 0))) + mf[c] * (ai.seNet[c] || 0);
      var l17 = l14 + l15 + (ai.otherTax[c] || 0);
      var l19 = Math.max(0, l17 - (ai.credits[c] || 0));
      var l21 = l19 * app[c];
      var l23 = Math.max(0, l21 - sum27);
      var l24 = 0.25 * p9;
      var l25 = c === 0 ? 0 : prev26 - prev27;
      var l26 = l24 + l25;
      var l27 = Math.min(l23, l26);
      out[c] = l27;
      prev26 = l26; prev27 = l27; sum27 += l27;
    }
    return out;
  }

  return { solar: solar, ev: ev, rental: rental, takeHome: takeHome, s1a: s1a, qbi: qbi, estTax: estTax, scheduleAI: scheduleAI, bracketTax: bracketTax };
}));
