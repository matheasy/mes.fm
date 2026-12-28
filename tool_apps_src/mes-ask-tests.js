/* node tool_apps_src/mes-ask-tests.js -- tests for mes.fm/main_js/mes-ask.js ("type it in words") */
var A = require('../mes.fm/main_js/mes-ask.js'), MC = require('./calculator/lib.js');
var pass = 0, fail = 0;
function eq(name, got, want) { var g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) pass++; else { fail++; console.log('FAIL', name, '\n  got ', g, '\n  want', w); } }
function val(text, want) { var r = A.calc(text); if (!r) { fail++; console.log('FAIL (null)', text); return; } var v = MC.evaluate(r.expr, { deg: true }); if (Math.abs(v - want) < 1e-9 * Math.max(1, Math.abs(want))) pass++; else { fail++; console.log('FAIL', text, '->', r.expr, '=', v, 'want', want); } }
eq('words', A.wordsToNumbers('twenty five plus one hundred and two'), '25 plus 102');
eq('words2', A.wordsToNumbers('three million'), '3000000');
eq('words-a-hundred', A.wordsToNumbers('a hundred and fifty six'), '156');
eq('pct-speech', A.percent('What is seventy three percent of a hundred and fifty six'), {eq: 2, a: 73, b: 156});
val('what is 38 percent of 75', 28.5);
val('What is 38% of 75?', 28.5);
val('100 multiplied by 84', 8400);
val('one hundred times eighty four', 8400);
val('what is 12 divided by 4', 3);
val('20 is what percent of 80', 25);
val('what percent of 80 is 20', 25);
val('increase 80 by 15 percent', 92);
val('decrease 200 by 10%', 180);
val('15% off 60', 51);
val('percent change from 50 to 75', 50);
val('square root of 144', 12);
val('5 squared plus 3 cubed', 52);
val('2 to the power of 10', 1024);
val('the cube root of 27', 3);
val('subtract 7 from 20', 13);
val('divide 81 by 9', 9);
val('half of 90', 45);
val('average of 2, 4 and 9', 5);
val('sine of 30', 0.5);
val('5 factorial', 120);
val('$1,250 times 3', 3750);
eq('plain expression is left alone', A.calc('2+2'), null);
eq('nonsense', A.calc('hello there'), null);
eq('p11', A.percent('if 13 is 0% and 24 is 100%, what percent is 20.35?'), { eq: 11, a: 13, b: 24, c: 20.35 });
eq('p11b', A.percent('13 is 0% and 24 is 100% 20.35 is what %'), { eq: 11, a: 13, b: 24, c: 20.35 });
eq('p11c', A.percent('where is 135 between 150 and 120'), { eq: 11, a: 150, b: 120, c: 135 });
eq('p1', A.percent('what percent of 80 is 20'), { eq: 1, a: 20, b: 80 });
eq('p1b', A.percent('20 is what % of 80'), { eq: 1, a: 20, b: 80 });
eq('p2', A.percent('what is 38 percent of 75'), { eq: 2, a: 38, b: 75 });
eq('p3', A.percent('15 is 30% of what'), { eq: 3, a: 15, b: 30 });
eq('p4 from-to', A.percent('from 80 to 100 what percent change'), { eq: 4, a: 80, b: 100 });
eq('p4 from-to bare', A.percent('from 80 to 100'), { eq: 4, a: 80, b: 100 });
eq('p4 to', A.percent('80 to 100 percent increase'), { eq: 4, a: 80, b: 100 });
eq('p4 plain numbers stay unread', A.percent('80 to 100'), null);
eq('p9 more than', A.percent("what's 20% more than 50"), { eq: 9, a: 50, b: 20 });
eq('p10 less than', A.percent('15% less than 80'), { eq: 10, a: 80, b: 15 });
eq('p2 tip', A.percent('18% tip on 45.50'), { eq: 2, a: 18, b: 45.5 });
eq('p4', A.percent('percent change from 50 to 75'), { eq: 4, a: 50, b: 75 });
eq('p5', A.percent('percentage difference between 10 and 12'), { eq: 5, a: 10, b: 12 });
eq('p9', A.percent('increase 80 by 15%'), { eq: 9, a: 80, b: 15 });
eq('p10', A.percent('20% off 60'), { eq: 10, a: 60, b: 20 });
eq('p10b', A.percent('decrease 200 by 10 percent'), { eq: 10, a: 200, b: 10 });
// the translated Percentage Calculator pages: [lang, text, row, A, B]
[
	['es', '¿Cuánto es el 15% de 80?', 2, 15, 80], ['es', 'cuanto es el 15 por ciento de 80', 2, 15, 80], ['es', 'el 12,5 % de 1.200', 2, 12.5, 1200], ['es', 'calcula el 15% de 80 por favor', 2, 15, 80],
	['es', '20 es qué porcentaje de 80', 1, 20, 80], ['es', '¿Qué porcentaje de 80 es 20?', 1, 20, 80], ['es', 'qué porcentaje representa 20 sobre 80', 1, 20, 80], ['es', '20 de 80 en porcentaje', 1, 20, 80],
	['es', '15 es el 30% de qué número', 3, 15, 30], ['es', '¿el 30 % de cuánto es 15?', 3, 15, 30],
	['es', 'variación porcentual de 50 a 75', 4, 50, 75], ['es', 'porcentaje de aumento de 50 a 75', 4, 50, 75], ['es', 'disminución de 80 a 60', 4, 80, 60],
	['es', 'diferencia porcentual entre 50 y 75', 5, 50, 75], ['es', 'porcentaje de diferencia entre 10 y 12', 5, 10, 12],
	['es', '80 x 15%', 7, 80, 15], ['es', '80 por 15 %', 7, 80, 15], ['es', '80 entre 15%', 8, 80, 15], ['es', '80 dividido por 15%', 8, 80, 15],
	['es', 'aumentar 80 en un 15%', 9, 80, 15], ['es', '80 más 15%', 9, 80, 15], ['es', 'sumar el 21% a 100', 9, 100, 21], ['es', 'incrementar 1.500 € en un 3,5%', 9, 1500, 3.5],
	['es', 'disminuir 80 en un 15%', 10, 80, 15], ['es', 'reducir 200 un 10 por ciento', 10, 200, 10], ['es', '80 menos 15%', 10, 80, 15], ['es', 'descuento del 20% sobre 60', 10, 60, 20], ['es', '20% de descuento en 60 €', 10, 60, 20],
	['pt', 'Quanto é 15% de 80?', 2, 15, 80], ['pt', 'quanto são 15 por cento de 80', 2, 15, 80], ['pt', '12,5% de R$ 1.200', 2, 12.5, 1200],
	['pt', '20 é quantos por cento de 80', 1, 20, 80], ['pt', 'qual a porcentagem de 20 em 80', 1, 20, 80], ['pt', 'que porcentagem de 80 é 20', 1, 20, 80], ['pt', 'quantos por cento é 20 de 80', 1, 20, 80],
	['pt', '15 é 30% de quanto', 3, 15, 30], ['pt', '30% de que número é 15', 3, 15, 30],
	['pt', 'variação percentual de 50 para 75', 4, 50, 75], ['pt', 'aumento de 50 para 75', 4, 50, 75], ['pt', 'de 80 para 60', 4, 80, 60],
	['pt', 'diferença percentual entre 50 e 75', 5, 50, 75], ['pt', 'diferença em porcentagem entre 10 e 12', 5, 10, 12],
	['pt', '80 vezes 15%', 7, 80, 15], ['pt', '80 dividido por 15%', 8, 80, 15],
	['pt', 'aumentar 80 em 15%', 9, 80, 15], ['pt', '80 mais 15%', 9, 80, 15], ['pt', 'acrescentar 10% a 250', 9, 250, 10],
	['pt', 'diminuir 80 em 15%', 10, 80, 15], ['pt', 'desconto de 20% em R$ 60', 10, 60, 20], ['pt', '80 menos 15 por cento', 10, 80, 15], ['pt', '20% de desconto em 60', 10, 60, 20],
	['id', 'berapa 15% dari 80', 2, 15, 80], ['id', '15 persen dari 80', 2, 15, 80], ['id', 'Berapakah 12,5% dari Rp 1.200.000?', 2, 12.5, 1200000], ['id', 'hitung 15% dari 80', 2, 15, 80],
	['id', '20 adalah berapa persen dari 80', 1, 20, 80], ['id', 'berapa persen 20 dari 80', 1, 20, 80], ['id', 'berapa persen dari 80 adalah 20', 1, 20, 80], ['id', 'persentase 20 dari 80', 1, 20, 80],
	['id', '15 adalah 30% dari berapa', 3, 15, 30], ['id', '30% dari berapa adalah 15', 3, 15, 30],
	['id', 'perubahan persen dari 50 ke 75', 4, 50, 75], ['id', 'kenaikan dari 50 menjadi 75', 4, 50, 75], ['id', 'persentase penurunan dari 80 ke 60', 4, 80, 60],
	['id', 'selisih persentase antara 50 dan 75', 5, 50, 75], ['id', 'perbedaan persen antara 10 dan 12', 5, 10, 12],
	['id', '80 kali 15%', 7, 80, 15], ['id', '80 dibagi 15%', 8, 80, 15],
	['id', 'naikkan 80 sebesar 15%', 9, 80, 15], ['id', '80 ditambah 15 persen', 9, 80, 15], ['id', 'tambahkan 10% ke 250', 9, 250, 10],
	['id', 'turunkan 80 sebesar 15%', 10, 80, 15], ['id', 'diskon 20% dari 60', 10, 60, 20], ['id', '80 dikurangi 15%', 10, 80, 15], ['id', 'kurangi 200 sebesar 10 persen', 10, 200, 10],
	['fr', 'Combien font 15 % de 80 ?', 2, 15, 80], ['fr', 'calculer 15 pour cent de 80', 2, 15, 80], ['fr', '12,5 % de 1 200 €', 2, 12.5, 1200], ['fr', 'quel est 15% de 80', 2, 15, 80],
	['fr', '20 représente quel pourcentage de 80', 1, 20, 80], ['fr', 'quel pourcentage de 80 est 20', 1, 20, 80], ['fr', 'quel pourcentage représente 20 sur 80', 1, 20, 80], ['fr', '20 sur 80 en pourcentage', 1, 20, 80],
	['fr', '15 représente 30 % de quel nombre', 3, 15, 30], ['fr', '30 % de combien font 15', 3, 15, 30],
	['fr', 'évolution de 50 à 75', 4, 50, 75], ['fr', "taux d'évolution de 50 à 75", 4, 50, 75], ['fr', 'pourcentage de baisse de 80 à 60', 4, 80, 60],
	['fr', 'écart en pourcentage entre 50 et 75', 5, 50, 75], ['fr', 'différence en pourcentage entre 10 et 12', 5, 10, 12],
	['fr', '80 fois 15 %', 7, 80, 15], ['fr', '80 divisé par 15 %', 8, 80, 15],
	['fr', 'augmenter 80 de 15 %', 9, 80, 15], ['fr', '80 plus 15%', 9, 80, 15], ['fr', 'ajouter 20 % à 250', 9, 250, 20],
	['fr', 'diminuer 80 de 15 %', 10, 80, 15], ['fr', 'remise de 20 % sur 60 €', 10, 60, 20], ['fr', '80 moins 15 pour cent', 10, 80, 15], ['fr', 'réduire 200 de 10%', 10, 200, 10],
	['de', 'Wie viel sind 15 % von 80?', 2, 15, 80], ['de', 'was sind 15 Prozent von 80', 2, 15, 80], ['de', '12,5 % von 1.200 €', 2, 12.5, 1200], ['de', 'berechne 15% von 80', 2, 15, 80],
	['de', '20 sind wie viel Prozent von 80', 1, 20, 80], ['de', 'wieviel Prozent sind 20 von 80', 1, 20, 80], ['de', 'wie viel Prozent von 80 sind 20', 1, 20, 80], ['de', '20 von 80 in Prozent', 1, 20, 80],
	['de', '15 sind 30 % von wie viel', 3, 15, 30], ['de', '30 % von welcher Zahl sind 15', 3, 15, 30],
	['de', 'Veränderung von 50 auf 75', 4, 50, 75], ['de', 'prozentuale Steigerung von 50 auf 75', 4, 50, 75], ['de', 'Rückgang von 80 auf 60', 4, 80, 60],
	['de', 'prozentualer Unterschied zwischen 50 und 75', 5, 50, 75], ['de', 'Unterschied in Prozent zwischen 10 und 12', 5, 10, 12],
	['de', '80 mal 15 %', 7, 80, 15], ['de', '80 geteilt durch 15 %', 8, 80, 15],
	['de', '80 um 15 % erhöhen', 9, 80, 15], ['de', '80 plus 15%', 9, 80, 15], ['de', 'erhöhe 250 um 10 Prozent', 9, 250, 10],
	['de', '80 um 15 % verringern', 10, 80, 15], ['de', '20 % Rabatt auf 60 €', 10, 60, 20], ['de', '80 minus 15%', 10, 80, 15], ['de', '200 abzüglich 10 %', 10, 200, 10]
].forEach(function (t) { eq(t[0] + ': ' + t[1], A.percent(t[1], t[0]), { eq: t[2], a: t[3], b: t[4] }); });
// Hindi, Vietnamese, Turkish, Japanese, Arabic (2026-12-03): local digits, full-width numbers, Turkish suffixes, 割, %15 ...
[['hi','80 का 15% कितना है',2,15,80],['hi','80 का 15 प्रतिशत कितना है?',2,15,80],['hi','८० का १५% कितना है',2,15,80],['hi','₹1,200 का 12.5% कितना होगा',2,12.5,1200],['hi','कृपया 80 का 15% बताओ',2,15,80],
 ['hi','20, 80 का कितना प्रतिशत है',1,20,80],['hi','20, 80 का कितने प्रतिशत है?',1,20,80],['hi','80 में 20 कितना प्रतिशत है',1,20,80],['hi','20 का 80 में कितना प्रतिशत है',1,20,80],
 ['hi','15, किस संख्या का 30% है',3,15,30],['hi','15 कितने का 30% है',3,15,30],['hi','किस संख्या का 30% 15 है',3,15,30],
 ['hi','50 से 75 तक प्रतिशत बदलाव',4,50,75],['hi','50 से 75 तक कितनी बढ़ोतरी',4,50,75],['hi','80 से 60 तक कमी',4,80,60],['hi','प्रतिशत बदलाव 50 से 75',4,50,75],
 ['hi','50 और 75 में प्रतिशत अंतर',5,50,75],['hi','10 और 12 में कितना फ़र्क है',5,10,12],
 ['hi','80 गुणा 15%',7,80,15],['hi','80 भाग 15%',8,80,15],
 ['hi','80 को 15% बढ़ाएँ',9,80,15],['hi','80 में 15% जोड़ें',9,80,15],['hi','250 पर 10% बढ़ोतरी',9,250,10],['hi','80 + 15%',9,80,15],
 ['hi','80 को 15% घटाएँ',10,80,15],['hi','60 पर 20% छूट',10,60,20],['hi','20% छूट 60 पर',10,60,20],['hi','200 को 10 प्रतिशत कम करें',10,200,10],
 ['vi','15% của 80 là bao nhiêu',2,15,80],['vi','15 phần trăm của 80',2,15,80],['vi','12,5% của 1.200.000 ₫ là bao nhiêu?',2,12.5,1200000],['vi','tính 15% của 80',2,15,80],
 ['vi','20 là bao nhiêu phần trăm của 80',1,20,80],['vi','20 chiếm bao nhiêu % của 80',1,20,80],['vi','bao nhiêu phần trăm của 80 là 20',1,20,80],['vi','20 trên 80 là bao nhiêu phần trăm',1,20,80],
 ['vi','15 là 30% của số nào',3,15,30],['vi','30% của số nào là 15',3,15,30],
 ['vi','phần trăm thay đổi từ 50 đến 75',4,50,75],['vi','tăng từ 50 lên 75',4,50,75],['vi','từ 80 xuống 60 giảm bao nhiêu phần trăm',4,80,60],['vi','phan tram thay doi tu 50 den 75',4,50,75],
 ['vi','chênh lệch phần trăm giữa 50 và 75',5,50,75],['vi','chênh lệch giữa 10 và 12',5,10,12],
 ['vi','80 nhân 15%',7,80,15],['vi','80 chia 15%',8,80,15],
 ['vi','tăng 80 thêm 15%',9,80,15],['vi','80 cộng 15%',9,80,15],['vi','cộng thêm 10% vào 250',9,250,10],
 ['vi','giảm 80 đi 15%',10,80,15],['vi','giảm giá 20% cho 60',10,60,20],['vi','60 giảm giá 20%',10,60,20],['vi','giảm 200 đi 10 phần trăm',10,200,10],
 ['tr',"80'in yüzde 15'i kaç",2,15,80],['tr',"80'in %15'i kaçtır?",2,15,80],['tr',"1.200 TL'nin yüzde 12,5'i ne kadar",2,12.5,1200],['tr','80 sayısının yüzde 15 kadarı kaçtır',2,15,80],
 ['tr',"20, 80'in yüzde kaçıdır",1,20,80],['tr',"20 sayısı 80'in yüzde kaçı",1,20,80],['tr',"80'de 20 yüzde kaç eder",1,20,80],['tr','20 80 sayısının yüzde kaçıdır',1,20,80],
 ['tr',"15 hangi sayının yüzde 30'u",3,15,30],['tr','15, hangi sayının yüzde 30 kadarıdır?',3,15,30],['tr',"yüzde 30'u 15 olan sayı kaç",3,15,30],
 ['tr',"50'den 75'e yüzde değişim",4,50,75],['tr',"50'den 75'e artış ne kadar",4,50,75],['tr',"80'den 60'a yüzde kaç",4,80,60],['tr','50 değerinden 75 değerine yüzde değişim',4,50,75],
 ['tr','50 ile 75 arasındaki yüzde fark',5,50,75],['tr','10 ve 12 arasındaki fark nedir',5,10,12],
 ['tr','80 çarpı yüzde 15',7,80,15],['tr','80 bölü %15',8,80,15],
 ['tr',"80'e yüzde 15 zam",9,80,15],['tr','80 değerini yüzde 15 artır',9,80,15],['tr','100 + %20 KDV',9,100,20],['tr',"250'ye %10 ekle",9,250,10],
 ['tr',"60 TL'ye yüzde 20 indirim",10,60,20],['tr','80 değerini yüzde 15 azalt',10,80,15],['tr','80 eksi yüzde 15',10,80,15],['tr','%20 indirimle 60',10,60,20],
 ['ja','80の15%はいくつ',2,15,80],['ja','８０の１５％はいくつですか？',2,15,80],['ja','1,200円の12.5%はいくら',2,12.5,1200],['ja','80 の 15 パーセントは？',2,15,80],
 ['ja','20は80の何%',1,20,80],['ja','20は80の何パーセントですか',1,20,80],['ja','80のうち20は何%',1,20,80],['ja','80に対する20の割合',1,20,80],
 ['ja','15は何の30%',3,15,30],['ja','30%が15になる数は',3,15,30],
 ['ja','50から75への増減率',4,50,75],['ja','50から75は何%増',4,50,75],['ja','80から60の減少率は？',4,80,60],
 ['ja','50と75のパーセントの差',5,50,75],['ja','10と12の%差',5,10,12],
 ['ja','80×15%',7,80,15],['ja','80÷15%',8,80,15],['ja','80割る15%',8,80,15],
 ['ja','80を15%増やす',9,80,15],['ja','80の15%増し',9,80,15],['ja','250に10%足す',9,250,10],
 ['ja','60円の20%引き',10,60,20],['ja','80を15%減らす',10,80,15],['ja','3000円の2割引き',10,3000,20],['ja','20%オフで60',10,60,20],
 ['ar','كم يساوي 15% من 80',2,15,80],['ar','كم يساوي ١٥٪ من ٨٠؟',2,15,80],['ar','ما هي 12.5% من 1,200',2,12.5,1200],['ar','احسب 15 بالمئة من 80',2,15,80],
 ['ar','كم نسبة 20 من 80',1,20,80],['ar','20 تساوي كم بالمئة من 80',1,20,80],['ar','ما النسبة المئوية لـ20 من 80',1,20,80],
 ['ar','15 هي 30% من أي عدد',3,15,30],['ar','30% من أي عدد تساوي 15',3,15,30],
 ['ar','نسبة التغير من 50 إلى 75',4,50,75],['ar','نسبة الزيادة من 50 إلى 75',4,50,75],['ar','من 80 إلى 60',4,80,60],
 ['ar','الفرق المئوي بين 50 و75',5,50,75],['ar','الفرق بين 10 و 12',5,10,12],
 ['ar','80 ضرب 15%',7,80,15],['ar','80 قسمة 15%',8,80,15],
 ['ar','زد 80 بنسبة 15%',9,80,15],['ar','أضف 10% إلى 250',9,250,10],['ar','80 زائد 15%',9,80,15],
 ['ar','خصم 20% على 60',10,60,20],['ar','أنقص 80 بنسبة 15%',10,80,15],['ar','60 مع خصم 20%',10,60,20],['ar','خصم ٢٠٪ على ٦٠ ريال',10,60,20]
].forEach(function (t) { eq(t[0] + ': ' + t[1], A.percent(t[1], t[0]), { eq: t[2], a: t[3], b: t[4] }); });
['es', 'pt', 'id', 'fr', 'de', 'hi', 'vi', 'tr', 'ja', 'ar'].forEach(function (l) {
	eq(l + ': English still works', A.percent('what is 38 percent of 75', l), { eq: 2, a: 38, b: 75 });
	eq(l + ': nonsense', A.percent('hola hello 12', l), null);
});
eq('en unaffected by the new languages', A.percent('cuanto es el 15% de 80'), null);
eq('en unaffected by Hindi', A.percent('80 का 15% कितना है'), null);
eq('ja: 80割る15 is a division, not 800%', A.normLang('80割る15%', 'ja'), '80割る15%');
eq('hi: Indian thousands 1,20,000', A.normLang('1,20,000', 'hi'), '120000');
eq('ar: Arabic-Indic digits and decimal mark', A.normLang('١٢٫٥٪', 'ar'), '12.5%');
eq('tr: suffixes', A.normLang("50'den 75'e", 'tr'), '50 den 75 e');
eq('fr: qu est-ce que', A.percent("Qu'est-ce que 15 % de 80 ?", 'fr'), { eq: 2, a: 15, b: 80 });
eq('a dot before three digits is a thousands separator, 0.125 is not', [A.normLang('1.500 y 0.125', 'es'), A.normLang('1 234,5', 'fr'), A.normLang('1 234,5', 'es')], ['1500 y 0.125', '1234.5', '1 234.5']);
// every example the translated pages show (ASK in build_percentage_translations.py) must be understood
(function () {
	var py = require('fs').readFileSync(require('path').join(__dirname, '..', 'build_percentage_translations.py'), 'utf8'), re = /^"(\w\w)": dict\(label=[\s\S]*?examples=\[([^\]]*)\]/gm, m, seen = 0;
	while ((m = re.exec(py))) { seen++; JSON.parse('[' + m[2] + ']').forEach(function (e) { var r = A.percent(e, m[1]); if (r) pass++; else { fail++; console.log('FAIL page example', m[1], e); } }); }
	eq('examples found for all ten languages', seen, 10);
})();
eq('g sphere', A.graph('graph a sphere with radius 7', 3).rows, ['x^2 + y^2 + z^2 = 49']);
eq('g sphere centre', A.graph('plot a sphere of radius 2 centered at (1, -2, 3)', 3).rows, ['(x - 1)^2 + (y + 2)^2 + (z - 3)^2 = 4']);
eq('g cylinder', A.graph('draw a cylinder radius 2 height 5', 3).rows, ['x^2 + y^2 = 4 {0 <= z <= 5}']);
eq('g torus', A.graph('graph a torus', 3).rows[0].indexOf('cos(v)') > 0, true);
eq('g eq3', A.graph('graph z = x^2 - y^2', 3).rows, ['z = x^2 - y^2']);
eq('g eq2', A.graph('plot x squared', 2).rows, ['y = x^2']);
eq('g circle', A.graph('graph a circle with radius 3', 2).rows, ['x^2 + y^2 = 9']);
eq('g line', A.graph('graph the line through (1, 2) and (3, 6)', 2).rows, ['y = 2(x - 1) + 2']);
eq('g sh', A.graph('graph spherical harmonic l=3 m=-2', 3).rows.slice(0, 2), ['l = 3', 'm = -2']);
eq('g none', A.graph('hello', 3), null);
eq('cas diff', A.cas('derivative of x^2 sin x'), { op: 'diff', q: 'x^2 sin x', v: null, said: 'derivative of x^2 sin x' });
eq('cas int', A.cas('integrate x squared from 0 to 1').a, '0');
eq('cas solve', A.cas('solve x^2 - 4 = 0').q, 'x^2 - 4 = 0');
eq('cas units', A.cas('convert 5 km to miles').op, 'units');
eq('cas units2', A.cas('60 mph in km/h').q, '60 mph to km/h');
eq('cas factor', A.cas('factor x^2 - 1').fn, 'factor');
eq('cas limit', A.cas('limit of sin(x)/x as x goes to 0').q, 'limit(sin(x)/x, x, 0)');
// grade questions in words (Final + Midterm Grade Calculators): every example chip on those pages is here
function gr(text, want) { var r = A.grade(text); if (!r) { fail++; console.log('FAIL (null)', text); return; } var got = {}; Object.keys(want).forEach(function (k) { got[k] = r[k]; }); eq('grade: ' + text, got, want); }
gr('If my midterm is forty percent of the course and I have 72, what do I need on it to pass?', { exam: 'midterm', cur: 72, w: 40, target: 50, tlabel: 'a pass', score: null });
gr('if my midterm is forty percent of the course what do I need on it to pass', { cur: null, w: 40, target: 50 });
gr('I have an 84, the midterm is worth 25%, I want an A', { exam: 'midterm', cur: 84, w: 25, target: 93, tlabel: 'an A' });
gr('I got 65 on a 30% midterm and had 80 before', { exam: 'midterm', cur: 80, w: 30, score: 65, target: null });
gr('I have a 78 and the final is worth 40%, what do I need for a B?', { exam: 'final', cur: 78, w: 40, target: 83, tlabel: 'a B' });
gr("What do I need on my final to pass if it's 30% and I'm at 62", { exam: 'final', cur: 62, w: 30, target: 50 });
gr("If I get 70 on a 25% final and I have 85, what's my grade", { exam: 'final', cur: 85, w: 25, score: 70, target: null });
gr('my grade is 88 the final counts for 20 percent and I want to keep a B+', { cur: 88, w: 20, target: 87 });
gr('the pass mark is 60 and my midterm is 35% of my grade, I have 55, can I still pass', { cur: 55, w: 35, target: 60, pass: 60 });
gr('midterm 40% current 72 want 85', { cur: 72, w: 40, target: 85 });
gr('72, final 30%, want 80', { cur: 72, w: 30, target: 80 });
gr("what do I need on the final for an 80 if I'm currently at 75 and it's worth 25%", { cur: 75, w: 25, target: 80 });
gr('final exam weight 50 current grade 61 target 70', { cur: 61, w: 50, target: 70 });
gr('I am sitting at a C+ and the final counts for 35 percent, how do I get a B', { cur: 77, w: 35, target: 83 });
gr('seventy two now, final is worth thirty, need eighty overall', { cur: 72, w: 30, target: 80 });
gr('what do I need for a pass', { target: 50, tlabel: 'a pass' });
eq('grade: not a grade question', A.grade('what is 2+2'), null);
eq('grade: nothing', A.grade('hello there'), null);
eq('grade: "for a pass" is not an A', A.grade('final is 30% and I have 70, what do I need for a pass').target, 50);
// GPA, weighted average and BMI in words (example chips on /gpacalculator, /weighted-average-calculator, /bmicalculator are here)
function pick(o, keys) { var g = {}; keys.forEach(function (k) { g[k] = o && o[k]; }); return g; }
eq('gpa list', A.gpa('A in calculus 4 credits, B+ in history 3 credits, 87% in chem 3 credits').courses, [{ n: 'Calculus', g: 'A', c: '4' }, { n: 'History', g: 'B+', c: '3' }, { n: 'Chem', g: '87', c: '3' }]);
eq('gpa list articles', A.gpa('an A in math (4 credits) and a B- in English 3 credits').courses, [{ n: 'Math', g: 'A', c: '4' }, { n: 'English', g: 'B-', c: '3' }]);
eq('gpa list no credits', A.gpa('I got an A in Biology, a C+ in Physics and a B in Art').courses.map(function (c) { return c.n + ' ' + c.g; }), ['Biology A', 'Physics C+', 'Art B']);
eq('gpa plan', pick(A.gpa('My GPA is 3.2 with 60 credits. What do I need next semester with 15 credits to get a 3.5?'), ['prior', 'plan', 'courses']), { prior: { gpa: 3.2, credits: 60 }, plan: { target: 3.5, credits: 15 }, courses: [] });
eq('gpa plan 2', pick(A.gpa("I have a 3.1 GPA after 45 credits and I'm taking 16 credits next term, how do I raise it to 3.4"), ['prior', 'plan']), { prior: { gpa: 3.1, credits: 45 }, plan: { target: 3.4, credits: 16 } });
eq('gpa plan chip', A.gpa('My GPA is 3.2 with 60 credits. What do I need next semester with 15 credits to get a 3.3?').plan, { target: 3.3, credits: 15 });
eq('gpa conv %', A.gpa('What is 87% as a GPA?').conv, '87%');
eq('gpa conv letter', A.gpa('what GPA is a B+').conv, 'B+');
eq('gpa conv 2', A.gpa('convert B- to gpa').conv, 'B-');
eq('gpa nothing', A.gpa('hello'), null);
eq('wavg percent', A.wavg('Quizzes 88 worth 20%, labs 92 worth 25%, midterm 76 worth 25%, final 81 worth 30%').rows, [{ n: 'Quizzes', v: '88', w: '20' }, { n: 'Labs', v: '92', w: '25' }, { n: 'Midterm', v: '76', w: '25' }, { n: 'Final', v: '81', w: '30' }]);
eq('wavg weight', A.wavg('85 with weight 2 and 90 with weight 3').rows, [{ n: '', v: '85', w: '2' }, { n: '', v: '90', w: '3' }]);
eq('wavg plain', A.wavg('average of 85, 90 and 72').rows.map(function (r) { return r.v + 'x' + r.w; }), ['85x1', '90x1', '72x1']);
eq('wavg credits', A.wavg('Calculus 91 4 credits, Physics 84 4 credits, History 78 3 credits').rows.map(function (r) { return r.n + ' ' + r.v + 'x' + r.w; }), ['Calculus 91x4', 'Physics 84x4', 'History 78x3']);
eq('wavg brackets', A.wavg('homework 95 (10%), tests 80 (90%)').rows.map(function (r) { return r.v + 'x' + r.w; }), ['95x10', '80x90']);
eq('wavg one number', A.wavg('85'), null);
eq('bmi ft lb', pick(A.bmi("I'm 5 foot 10 and 180 pounds"), ['kg', 'cm']), { kg: 81.65, cm: 177.8 });
eq('bmi short', pick(A.bmi("5'10 180lbs"), ['kg', 'cm']), { kg: 81.65, cm: 177.8 });
eq('bmi metric', pick(A.bmi('175 cm and 70 kg'), ['kg', 'cm']), { kg: 70, cm: 175 });
eq('bmi metres', pick(A.bmi('1.75 m and 70 kilos'), ['kg', 'cm']), { kg: 70, cm: 175 });
eq('bmi decimal metres then a bare weight', pick(A.bmi('1.75 m 70'), ['kg', 'cm']), { kg: 70, cm: 175 });
eq('bmi 1 m 75', pick(A.bmi('1 m 75 and 70 kg'), ['kg', 'cm']), { kg: 70, cm: 175 });
eq('bmi stone', pick(A.bmi('6 ft, 12 stone 4'), ['kg', 'cm']), { kg: 78.02, cm: 182.9 });
eq('bmi words', pick(A.bmi('I am five feet four inches and weigh one hundred thirty'), ['kg', 'cm']), { kg: 58.97, cm: 162.6 });
eq('bmi bare weight', pick(A.bmi('height 160cm weight 55'), ['kg', 'cm']), { kg: 55, cm: 160 });
eq('bmi nothing', A.bmi('hello'), null);
// every example chip of every language page must read fully (the chips are MESAsk.TEXT, shown on the GPA / BMI pages)
var LCODE = { pt: 'pt-BR', zh: 'zh-CN' };
Object.keys(A.TEXT.bmi).forEach(function (l) { A.TEXT.bmi[l].ex.forEach(function (t) { var r = A.bmi(t, LCODE[l] || l); eq('bmi chip ' + l + ': ' + t, !!(r && r.kg > 30 && r.kg < 120 && r.cm > 140 && r.cm < 200), true); }); });
Object.keys(A.TEXT.gpa).forEach(function (l) {
	var ex = A.TEXT.gpa[l].ex, lg = LCODE[l] || l;
	eq('gpa chip ' + l + ' courses', A.gpa(ex[0], lg).courses.map(function (c) { return c.g + '/' + c.c; }), ['A/4', 'B+/3', '87/3']);
	eq('gpa chip ' + l + ' plan', pick(A.gpa(ex[1], lg), ['prior', 'plan']), { prior: { gpa: 3.2, credits: 60 }, plan: { target: 3.3, credits: 15 } });
	eq('gpa chip ' + l + ' conv', A.gpa(ex[2], lg).conv, '87%');
});
eq('gpa es names keep accents', A.gpa('A en Química 3 créditos', 'es').courses[0].n, 'Química');
eq('bmi es bare metric', pick(A.bmi('mido 1,75 y peso 70', 'es'), ['kg', 'cm']), { kg: 70, cm: 175 });
eq('bmi fr 1m75', A.bmi('1m75 70 kg', 'fr').cm, 175);
eq('bmi vi 1m7', A.bmi('cao 1m7 nặng 60 kg', 'vi').cm, 170);
eq('bmi es imperial', A.bmi('5 pies 7 pulgadas, 150 libras', 'es').imperial, true);
Object.keys(A.BOX_UI).forEach(function (l) { eq('box words ' + l, A.BOX_UI[l].length, 4); });
// body details (BMR / TDEE / Macro Calculator chips)
function bd(t, want) { gr2(t, A.body(t), want); }
function gr2(t, r, want) { if (!r) { fail++; console.log('FAIL (null)', t); return; } eq('body: ' + t, pick(r, Object.keys(want)), want); }
bd("30 year old man, 5'10, 180 lbs, moderately active", { age: 30, sex: 'm', act: 'mod', kg: 81.65, cm: 177.8 });
bd('45 year old woman, 165 cm, 68 kg, desk job', { age: 45, sex: 'f', act: 'sed', kg: 68, cm: 165 });
bd("I'm a 25 year old guy, 6 foot, 200 pounds, I lift 5 days a week", { age: 25, sex: 'm', act: 'mod', kg: 90.72 });
bd("30 yo male 5'10 180 lbs moderately active, want to lose weight", { goal: -0.5, act: 'mod' });
bd('I am 52, female, 5 ft 4, 150 lb, sedentary, maintain', { age: 52, sex: 'f', act: 'sed', goal: 0, kg: 68.04 });
bd('28-year-old woman 170cm 60kg very active want to build muscle', { age: 28, act: 'very', goal: 0.5, cm: 170 });
eq('body nothing', A.body('hello'), null);
// fitness readers (every example chip on those pages is here)
function fx(name, r, want) { if (!r) { fail++; console.log('FAIL (null)', name); return; } eq(name, pick(r, Object.keys(want)), want); }
fx('lift 1', A.lift('I benched 225 for 5 reps'), { w: 225, r: 5, lift: 'bench' });
fx('lift chip', A.lift('I benched 225 lbs for 5 reps'), { w: 225, u: 'lb', r: 5 });
fx('lift 2', A.lift('Squat 100 kg x 8, I weigh 80 kg'), { w: 100, u: 'kg', r: 8, lift: 'squat', bw: 80 });
fx('lift 3', A.lift('Deadlift 315 lbs for 3 reps, male, I weigh 180 lbs'), { w: 315, u: 'lb', r: 3, lift: 'deadlift', bw: 180, sex: 'm' });
fx('lift 4', A.lift('5x135 overhead press'), { w: 135, r: 5, lift: 'ohp' });
fx('pace 1', A.pace('I ran a 5k in 25 minutes'), { d: 5, du: 'km', t: '25:00', p: null });
fx('pace 2', A.pace('What pace for a sub 2 hour half marathon?'), { d: 21.0975, t: '2:00:00' });
fx('pace 3', A.pace('10 miles at 8 minute pace'), { d: 10, du: 'mi', p: '8:00', pu: 'mi', t: null });
fx('pace 4', A.pace('How long to run 10 km at 5:30 per km?'), { d: 10, p: '5:30', pu: 'km' });
fx('pace 5', A.pace('I ran 6.2 miles in 52 minutes 30 seconds'), { d: 6.2, du: 'mi', t: '52:30' });
fx('burn 1', A.burn('I ran 30 minutes at 6 mph and lifted weights for 45 minutes, I weigh 180 lbs'), { kg: 81.65, items: [{ id: 'run-6', min: 30, days: 1 }, { id: 'weights-v', min: 45, days: 1 }] });
fx('burn 2', A.burn('Swimming for an hour 3 times a week, 70 kg'), { kg: 70, items: [{ id: 'swim-l', min: 60, days: 3 }] });
fx('burn 3', A.burn('Walked the dog 40 minutes every day and did yoga for 1 hour'), { items: [{ id: 'dog', min: 40, days: 7 }, { id: 'yoga', min: 60, days: 1 }] });
fx('burn pace', A.burn('ran 45 minutes at 8 minute miles, 75 kg'), { items: [{ id: 'run-8', min: 45, days: 1 }] });
fx('sleep 1', A.sleep('I need to wake up at 6:30'), { mode: 'wake', time: '06:30' });
fx('sleep 2', A.sleep('What time should I go to bed if I wake up at 7am?'), { mode: 'wake', time: '07:00' });
fx('sleep 3', A.sleep('I want to go to bed at 11pm'), { mode: 'bed', time: '23:00' });
fx('sleep 4', A.sleep('Going to sleep now'), { mode: 'now' });
fx('sleep 5', A.sleep('alarm for 5:45'), { mode: 'wake', time: '05:45' });
fx('heart 1', A.heart('I am 40 and my resting heart rate is 60'), { age: 40, rest: 60, max: null });
fx('heart 2', A.heart('35 years old, resting hr 52, max heart rate 188'), { age: 35, rest: 52, max: 188 });
fx('heart 3', A.heart('55 year old, resting pulse 70'), { age: 55, rest: 70 });
fx('protein 1', A.protein('I weigh 180 lbs and want to build muscle'), { kg: 81.65, goal: 'muscle' });
fx('protein 2', A.protein('70 kg vegan runner'), { kg: 70, goal: 'endurance', diet: 'vegan' });
fx('protein 3', A.protein('68 year old woman, 150 pounds'), { goal: 'older', kg: 68.04 });
fx('water 1', A.water('30 year old woman, 140 lbs, I exercise 45 minutes a day in hot weather'), { sex: 'f', kg: 63.5, ex: 45, cl: 'hot' });
fx('water 2', A.water('80 kg man, work out for an hour'), { sex: 'm', kg: 80, ex: 60 });
fx('water 3', A.water('Pregnant, 65 kg, mild weather'), { sex: 'f', kg: 65, st: 'preg', cl: 'temp' });
fx('ideal 1', A.body("Woman, 5'6"), { sex: 'f', cm: 167.6 });
fx('ideal 2', A.body('man 180 cm'), { sex: 'm', cm: 180 });
console.log(pass + ' passed, ' + fail + ' failed'); if (fail) process.exit(1);
