#!/usr/bin/env python3
"""Percentage Calculator in 5 more languages (2026-10-24): es /calculadora-de-porcentaje, pt-BR /calculadora-de-porcentagem,
id /kalkulator-persen, fr /calcul-pourcentage, de /prozentrechner.

Each page is generated from the English page mes.fm/percentagecalculator/index.html (the source of truth: never hand-edit the
generated pages, re-run this after changing the English one). Per language it swaps in the head (title, descriptions, canonical,
og:url, og:locale, JSON-LD), the header title + tagline, h1 + intro, the 10 calculation sentences (input order is never changed,
so A and B stay what the script expects), "Answer:" / "Formula:", Share Calculations and the Important Notes box, and sets
window.PC_I18N (toolbar / toast strings + decimal comma + share path) for js/percentagecalculator.js, which looks every visible
string up there. The English-only Android-tester banner is dropped; the "Type it in words" box gets this language's label,
placeholder, examples and messages (ASK table) and calls MESAsk.percent(text, code) (main_js/mes-ask.js reads es / pt / id /
fr / de phrasings, and English too). The site shell (info bar, menu, sidebar, footer, Comments) stays English, as on the translated BMI pages.
All six pages get hreflang links (x-default = English) and a language menu under the intro (marker PC-LANGS; a right-aligned "🌐 English ▾" <details> button like the BMI pages' .bm-lang, real <a href> links).
The page keeps <base href="/percentagecalculator/">, so its images / script / css load from the English folder.

Dry-runs by default; --apply writes. Idempotent.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
SRC = SITE / "percentagecalculator" / "index.html"
APPLY = "--apply" in sys.argv

LANGS = {
"es": dict(
    slug="calculadora-de-porcentaje", lang="es", locale="es_ES", label="Español", dec=",",
    title="Calculadora de Porcentajes", doc_title="Calculadora de Porcentajes Gratis | MES",
    desc="Calculadora de porcentajes gratis: calcula el porcentaje de un número, aumentos y descuentos, la variación y la diferencia porcentual, fracciones y proporciones.",
    brand="MES Calculadora de Porcentajes", tag="Calcula aumentos y descuentos, proporciones, fracciones y más",
    intro="Nuestra calculadora de porcentajes gratis calcula porcentajes de todo tipo: proporciones, fracciones, estadísticas, aumentos o disminuciones porcentuales y diferencias porcentuales.",
    intro2="¡Los resultados y las fórmulas (pulsa el botón «?») se calculan automáticamente mientras escribes! Puedes escribir los decimales con coma (12,5) o con punto (12.5).",
    learn='Aprende lo básico de los porcentajes: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (en inglés)',
    share="Compartir cálculos", answer="Resultado:", formula="Fórmula:",
    eq={1: "¿{A} es qué porcentaje de {B}?", 2: "¿Cuánto es el {A} % de {B}?", 3: "¿{A} es el {B} % de qué número?",
        4: "¿Aumento/disminución de {A} a {B}?", 5: "¿Diferencia porcentual entre {A} y {B}?", 6: "Porcentaje de la fracción mixta:",
        7: "¿{A} x {B} %?", 8: "¿{A} / {B} %?", 9: "Aumentar {A} en un {B} %", 10: "Disminuir {A} en un {B} %"},
    notes_btn="Notas importantes sobre nuestra calculadora",
    notes="""<h2 class="header2 header2--top">Cómo calcular un porcentaje</h2>
		<p class="sentence">Para saber qué porcentaje es un número de otro, divide el primero entre el segundo y multiplica por 100: 15 de 60 es 15 / 60 × 100 = 25 %. Para calcular el porcentaje de un número, multiplica el número por el porcentaje y divide entre 100: el 20 % de 80 es 80 × 20 / 100 = 16.</p>
		<h3 class="header3">Aumentos, descuentos y variación porcentual</h3>
		<p class="sentence">Para aplicar un descuento del 15 % a 40 €, calcula 40 × (1 − 15 / 100) = 34 €. Para subir un precio un 10 %, multiplica por 1,10. La variación porcentual de A a B es (B − A) / A × 100: de 50 a 65 hay un aumento del 30 %.</p>
		<h2 class="header2">Ahorra tiempo con el teclado</h2>
		<p class="sentence">Los resultados se calculan mientras escribes. En un ordenador puedes pasar a la siguiente casilla con la tecla «Tab» y volver a la anterior con «Mayús + Tab», sin usar el ratón. Pulsa un resultado para copiarlo.</p>
		<h2 class="header2">Notación científica</h2>
		<p class="sentence">Si el resultado es muy pequeño o muy grande, puede aparecer en notación científica para que quepa en la casilla: un número multiplicado por 10 elevado a una potencia negativa (números pequeños) o positiva (números grandes). Por ejemplo, 0,000027 = 2,7x10<sup>-5</sup> y 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Fórmulas de los cálculos</h2>
		<p class="sentence">Pulsa el signo de interrogación, <span class="button-icon button-icon--off">?</span>, junto a cada cálculo para ver su fórmula con tus números. Con el botón «+» añades otra fila al mismo cálculo, y «Etiquetas» y «Guardar» te permiten nombrar y guardar tus cálculos en este navegador.</p>""",
    js={"Copy failed": "No se pudo copiar", "Shared calculations loaded": "Cálculos compartidos cargados", "Hide labels": "Ocultar etiquetas",
        "Labels": "Etiquetas", "Open '{n}'": "Abrir «{n}»", "Opened '{n}'": "«{n}» abierto", "Delete '{n}'": "Borrar «{n}»",
        "Delete saved calculation {n}": "Borrar el cálculo guardado {n}", "Deleted '{n}' (click here to undo)": "«{n}» borrado (pulsa aquí para deshacer)",
        "Type some numbers into a calculation first, then press Save": "Primero escribe algunos números en un cálculo y luego pulsa Guardar",
        "Name this saved calculation (up to 20 characters):": "Nombre para este cálculo (hasta 20 caracteres):",
        "Replace the existing '{n}'?": "¿Reemplazar «{n}»?", "Saved '{n}'": "«{n}» guardado", "Cleared": "Todo borrado",
        "Remove this row": "Quitar esta fila", "Copied {n}": "Copiado: {n}", "Update Calculations": "Actualizar cálculos", "Link copied": "Enlace copiado",
        "Click to copy": "Pulsa para copiar", "Percentage of the mixed fraction": "Porcentaje de la fracción mixta", "Drag to reorder": "Arrastra para reordenar",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Reordena este cálculo: arrástralo o usa las flechas arriba y abajo",
        "Expand: {n}": "Mostrar: {n}", "Expand": "Mostrar", "Collapse": "Plegar", "Expand this calculation": "Mostrar este cálculo",
        "Collapse this calculation": "Plegar este cálculo", "Expand all": "Mostrar todo", "Collapse all": "Plegar todo",
        "Empty every calculation": "Vaciar todos los cálculos", "Clear all": "Borrar todo",
        "Reset layout": "Orden original", "Label: e.g. Personal taxes, Business, Discount": "Etiqueta: p. ej. Impuestos, Negocio, Descuento",
        "Label for calculation {n}": "Etiqueta del cálculo {n}", "Keep the current numbers under a name": "Guarda los números actuales con un nombre",
        "Save": "Guardar", "Saved calculations": "Cálculos guardados"},
),
"pt": dict(
    slug="calculadora-de-porcentagem", lang="pt-BR", locale="pt_BR", label="Português", dec=",",
    title="Calculadora de Porcentagem", doc_title="Calculadora de Porcentagem Grátis | MES",
    desc="Calculadora de porcentagem grátis: calcule a porcentagem de um número, aumentos e descontos, a variação e a diferença percentual, frações e proporções.",
    brand="MES Calculadora de Porcentagem", tag="Calcule aumentos e descontos, proporções, frações e mais",
    intro="Nossa calculadora de porcentagem grátis calcula porcentagens de todo tipo: proporções, frações, estatísticas, aumentos ou reduções percentuais e diferenças percentuais.",
    intro2="Os resultados e as fórmulas (toque no botão “?”) são calculados automaticamente enquanto você digita! Você pode digitar os decimais com vírgula (12,5) ou com ponto (12.5).",
    learn='Aprenda o básico das porcentagens: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (em inglês)',
    share="Compartilhar cálculos", answer="Resultado:", formula="Fórmula:",
    eq={1: "{A} é quantos por cento de {B}?", 2: "Quanto é {A} % de {B}?", 3: "{A} é {B} % de quanto?",
        4: "Aumento/redução de {A} para {B}?", 5: "Diferença percentual entre {A} e {B}?", 6: "Porcentagem da fração mista:",
        7: "{A} x {B} %?", 8: "{A} / {B} %?", 9: "Aumentar {A} em {B} %", 10: "Diminuir {A} em {B} %"},
    notes_btn="Notas importantes sobre a nossa calculadora",
    notes="""<h2 class="header2 header2--top">Como calcular porcentagem</h2>
		<p class="sentence">Para saber quantos por cento um número é de outro, divida o primeiro pelo segundo e multiplique por 100: 15 de 60 é 15 / 60 × 100 = 25 %. Para calcular a porcentagem de um número, multiplique o número pela porcentagem e divida por 100: 20 % de 80 é 80 × 20 / 100 = 16.</p>
		<h3 class="header3">Aumentos, descontos e variação percentual</h3>
		<p class="sentence">Para dar um desconto de 15 % em R$ 40, calcule 40 × (1 − 15 / 100) = R$ 34. Para aumentar um preço em 10 %, multiplique por 1,10. A variação percentual de A para B é (B − A) / A × 100: de 50 para 65 há um aumento de 30 %.</p>
		<h2 class="header2">Economize tempo com o teclado</h2>
		<p class="sentence">Os resultados são calculados enquanto você digita. No computador, passe para o próximo campo com a tecla “Tab” e volte com “Shift + Tab”, sem usar o mouse. Clique em um resultado para copiá-lo.</p>
		<h2 class="header2">Notação científica</h2>
		<p class="sentence">Se o resultado for muito pequeno ou muito grande, ele pode aparecer em notação científica para caber no campo: um número multiplicado por 10 elevado a uma potência negativa (números pequenos) ou positiva (números grandes). Por exemplo, 0,000027 = 2,7x10<sup>-5</sup> e 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Fórmulas dos cálculos</h2>
		<p class="sentence">Clique no ponto de interrogação, <span class="button-icon button-icon--off">?</span>, ao lado de cada cálculo para ver a fórmula com os seus números. O botão “+” adiciona outra linha ao mesmo cálculo, e “Rótulos” e “Salvar” permitem dar nome e guardar seus cálculos neste navegador.</p>""",
    js={"Copy failed": "Não foi possível copiar", "Shared calculations loaded": "Cálculos compartilhados carregados", "Hide labels": "Ocultar rótulos",
        "Labels": "Rótulos", "Open '{n}'": "Abrir “{n}”", "Opened '{n}'": "“{n}” aberto", "Delete '{n}'": "Excluir “{n}”",
        "Delete saved calculation {n}": "Excluir o cálculo salvo {n}", "Deleted '{n}' (click here to undo)": "“{n}” excluído (clique aqui para desfazer)",
        "Type some numbers into a calculation first, then press Save": "Primeiro digite alguns números em um cálculo e depois clique em Salvar",
        "Name this saved calculation (up to 20 characters):": "Nome para este cálculo (até 20 caracteres):",
        "Replace the existing '{n}'?": "Substituir “{n}”?", "Saved '{n}'": "“{n}” salvo", "Cleared": "Tudo apagado",
        "Remove this row": "Remover esta linha", "Copied {n}": "Copiado: {n}", "Update Calculations": "Atualizar cálculos", "Link copied": "Link copiado",
        "Click to copy": "Clique para copiar", "Percentage of the mixed fraction": "Porcentagem da fração mista", "Drag to reorder": "Arraste para reordenar",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Reordene este cálculo: arraste ou use as setas para cima e para baixo",
        "Expand: {n}": "Mostrar: {n}", "Expand": "Mostrar", "Collapse": "Recolher", "Expand this calculation": "Mostrar este cálculo",
        "Collapse this calculation": "Recolher este cálculo", "Expand all": "Mostrar tudo", "Collapse all": "Recolher tudo",
        "Empty every calculation": "Esvaziar todos os cálculos", "Clear all": "Limpar tudo",
        "Reset layout": "Ordem original", "Label: e.g. Personal taxes, Business, Discount": "Rótulo: ex. Impostos, Empresa, Desconto",
        "Label for calculation {n}": "Rótulo do cálculo {n}", "Keep the current numbers under a name": "Guarde os números atuais com um nome",
        "Save": "Salvar", "Saved calculations": "Cálculos salvos"},
),
"id": dict(
    slug="kalkulator-persen", lang="id", locale="id_ID", label="Bahasa Indonesia", dec=",",
    title="Kalkulator Persen", doc_title="Kalkulator Persen Online Gratis | MES",
    desc="Kalkulator persen gratis: hitung persen dari suatu angka, kenaikan dan diskon, perubahan dan selisih persentase, pecahan, dan perbandingan dengan mudah.",
    brand="MES Kalkulator Persen", tag="Hitung kenaikan dan diskon, perbandingan, pecahan, dan lainnya",
    intro="Kalkulator persen online gratis kami menghitung segala jenis persentase: perbandingan, pecahan, statistik, kenaikan atau penurunan persen, dan selisih persentase.",
    intro2="Hasil dan rumusnya (tekan tombol “?”) dihitung otomatis saat Anda mengetik! Desimal boleh ditulis dengan koma (12,5) atau titik (12.5).",
    learn='Pelajari dasar-dasar persen: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (bahasa Inggris)',
    share="Bagikan perhitungan", answer="Hasil:", formula="Rumus:",
    eq={1: "{A} adalah berapa persen dari {B}?", 2: "Berapa {A} % dari {B}?", 3: "{A} adalah {B} % dari berapa?",
        4: "Kenaikan/penurunan dari {A} ke {B}?", 5: "Selisih persentase antara {A} dan {B}?", 6: "Persentase pecahan campuran:",
        7: "{A} x {B} %?", 8: "{A} / {B} %?", 9: "Naikkan {A} sebesar {B} %", 10: "Turunkan {A} sebesar {B} %"},
    notes_btn="Catatan penting tentang kalkulator kami",
    notes="""<h2 class="header2 header2--top">Cara menghitung persen</h2>
		<p class="sentence">Untuk mengetahui berapa persen suatu angka dari angka lain, bagi angka pertama dengan angka kedua lalu kalikan 100: 15 dari 60 adalah 15 / 60 × 100 = 25 %. Untuk menghitung persen dari suatu angka, kalikan angka itu dengan persennya lalu bagi 100: 20 % dari 80 adalah 80 × 20 / 100 = 16.</p>
		<h3 class="header3">Kenaikan, diskon, dan perubahan persen</h3>
		<p class="sentence">Untuk diskon 15 % dari Rp 40.000, hitung 40.000 × (1 − 15 / 100) = Rp 34.000. Untuk menaikkan harga 10 %, kalikan dengan 1,10. Perubahan persen dari A ke B adalah (B − A) / A × 100: dari 50 ke 65 naik 30 %.</p>
		<h2 class="header2">Hemat waktu dengan keyboard</h2>
		<p class="sentence">Hasil dihitung saat Anda mengetik. Di komputer, pindah ke kotak berikutnya dengan tombol “Tab” dan kembali dengan “Shift + Tab”, tanpa mouse. Klik sebuah hasil untuk menyalinnya.</p>
		<h2 class="header2">Notasi ilmiah</h2>
		<p class="sentence">Jika hasilnya sangat kecil atau sangat besar, hasil bisa tampil dalam notasi ilmiah agar muat di kotak: sebuah angka dikalikan 10 pangkat negatif (angka kecil) atau pangkat positif (angka besar). Contohnya, 0,000027 = 2,7x10<sup>-5</sup> dan 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Rumus perhitungan</h2>
		<p class="sentence">Klik tanda tanya, <span class="button-icon button-icon--off">?</span>, di samping setiap perhitungan untuk melihat rumusnya dengan angka Anda. Tombol “+” menambah baris baru pada perhitungan yang sama, sedangkan “Label” dan “Simpan” memungkinkan Anda memberi nama dan menyimpan perhitungan di browser ini.</p>""",
    js={"Copy failed": "Gagal menyalin", "Shared calculations loaded": "Perhitungan yang dibagikan sudah dimuat", "Hide labels": "Sembunyikan label",
        "Labels": "Label", "Open '{n}'": "Buka “{n}”", "Opened '{n}'": "“{n}” dibuka", "Delete '{n}'": "Hapus “{n}”",
        "Delete saved calculation {n}": "Hapus perhitungan tersimpan {n}", "Deleted '{n}' (click here to undo)": "“{n}” dihapus (klik di sini untuk membatalkan)",
        "Type some numbers into a calculation first, then press Save": "Ketik beberapa angka di sebuah perhitungan dulu, lalu tekan Simpan",
        "Name this saved calculation (up to 20 characters):": "Nama untuk perhitungan ini (maks. 20 karakter):",
        "Replace the existing '{n}'?": "Ganti “{n}”?", "Saved '{n}'": "“{n}” disimpan", "Cleared": "Semua dikosongkan",
        "Remove this row": "Hapus baris ini", "Copied {n}": "Disalin: {n}", "Update Calculations": "Perbarui perhitungan", "Link copied": "Tautan disalin",
        "Click to copy": "Klik untuk menyalin", "Percentage of the mixed fraction": "Persentase pecahan campuran", "Drag to reorder": "Seret untuk mengurutkan",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Urutkan perhitungan ini: seret, atau gunakan tombol panah atas dan bawah",
        "Expand: {n}": "Tampilkan: {n}", "Expand": "Tampilkan", "Collapse": "Lipat", "Expand this calculation": "Tampilkan perhitungan ini",
        "Collapse this calculation": "Lipat perhitungan ini", "Expand all": "Tampilkan semua", "Collapse all": "Lipat semua",
        "Empty every calculation": "Kosongkan semua perhitungan", "Clear all": "Hapus semua",
        "Reset layout": "Urutan awal", "Label: e.g. Personal taxes, Business, Discount": "Label: mis. Pajak, Usaha, Diskon",
        "Label for calculation {n}": "Label untuk perhitungan {n}", "Keep the current numbers under a name": "Simpan angka saat ini dengan sebuah nama",
        "Save": "Simpan", "Saved calculations": "Perhitungan tersimpan"},
),
"fr": dict(
    slug="calcul-pourcentage", lang="fr", locale="fr_FR", label="Français", dec=",",
    title="Calcul de Pourcentage", doc_title="Calcul de Pourcentage en Ligne Gratuit | MES",
    desc="Calculatrice de pourcentage gratuite : pourcentage d'un nombre, hausse et remise, taux d'évolution, écart en pourcentage, fractions et proportions.",
    brand="MES Calcul de Pourcentage", tag="Calculez hausses et remises, proportions, fractions et plus",
    intro="Notre calculatrice de pourcentage gratuite calcule toutes sortes de pourcentages : proportions, fractions, statistiques, hausses ou baisses en pourcentage et écarts en pourcentage.",
    intro2="Les résultats et les formules (cliquez sur le bouton « ? ») se calculent automatiquement pendant la saisie ! Vous pouvez écrire les décimales avec une virgule (12,5) ou un point (12.5).",
    learn='Les bases des pourcentages : <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (en anglais)',
    share="Partager les calculs", answer="Résultat :", formula="Formule :",
    eq={1: "{A} représente quel pourcentage de {B} ?", 2: "Combien font {A} % de {B} ?", 3: "{A} représente {B} % de quel nombre ?",
        4: "Évolution de {A} à {B} ?", 5: "Écart en pourcentage entre {A} et {B} ?", 6: "Pourcentage de la fraction mixte :",
        7: "{A} x {B} % ?", 8: "{A} / {B} % ?", 9: "Augmenter {A} de {B} %", 10: "Diminuer {A} de {B} %"},
    notes_btn="Notes importantes sur notre calculatrice",
    notes="""<h2 class="header2 header2--top">Comment calculer un pourcentage</h2>
		<p class="sentence">Pour savoir quel pourcentage un nombre représente d'un autre, divisez le premier par le second puis multipliez par 100 : 15 sur 60 font 15 / 60 × 100 = 25 %. Pour calculer le pourcentage d'un nombre, multipliez ce nombre par le pourcentage puis divisez par 100 : 20 % de 80 font 80 × 20 / 100 = 16.</p>
		<h3 class="header3">Hausses, remises et taux d'évolution</h3>
		<p class="sentence">Pour une remise de 15 % sur 40 €, calculez 40 × (1 − 15 / 100) = 34 €. Pour augmenter un prix de 10 %, multipliez-le par 1,10. Le taux d'évolution de A à B est (B − A) / A × 100 : de 50 à 65, la hausse est de 30 %.</p>
		<h2 class="header2">Gagnez du temps avec le clavier</h2>
		<p class="sentence">Les résultats se calculent pendant la saisie. Sur ordinateur, passez à la case suivante avec la touche « Tab » et revenez à la précédente avec « Maj + Tab », sans la souris. Cliquez sur un résultat pour le copier.</p>
		<h2 class="header2">Notation scientifique</h2>
		<p class="sentence">Si le résultat est très petit ou très grand, il peut s'afficher en notation scientifique pour tenir dans la case : un nombre multiplié par 10 à une puissance négative (petits nombres) ou positive (grands nombres). Par exemple, 0,000027 = 2,7x10<sup>-5</sup> et 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Formules des calculs</h2>
		<p class="sentence">Cliquez sur le point d'interrogation, <span class="button-icon button-icon--off">?</span>, à côté de chaque calcul pour voir sa formule avec vos nombres. Le bouton « + » ajoute une ligne au même calcul, et « Étiquettes » et « Enregistrer » permettent de nommer et de garder vos calculs dans ce navigateur.</p>""",
    js={"Copy failed": "Échec de la copie", "Shared calculations loaded": "Calculs partagés chargés", "Hide labels": "Masquer les étiquettes",
        "Labels": "Étiquettes", "Open '{n}'": "Ouvrir « {n} »", "Opened '{n}'": "« {n} » ouvert", "Delete '{n}'": "Supprimer « {n} »",
        "Delete saved calculation {n}": "Supprimer le calcul enregistré {n}", "Deleted '{n}' (click here to undo)": "« {n} » supprimé (cliquez ici pour annuler)",
        "Type some numbers into a calculation first, then press Save": "Saisissez d'abord des nombres dans un calcul, puis cliquez sur Enregistrer",
        "Name this saved calculation (up to 20 characters):": "Nom de ce calcul (20 caractères maximum) :",
        "Replace the existing '{n}'?": "Remplacer « {n} » ?", "Saved '{n}'": "« {n} » enregistré", "Cleared": "Tout est effacé",
        "Remove this row": "Supprimer cette ligne", "Copied {n}": "Copié : {n}", "Update Calculations": "Mettre à jour", "Link copied": "Lien copié",
        "Click to copy": "Cliquez pour copier", "Percentage of the mixed fraction": "Pourcentage de la fraction mixte", "Drag to reorder": "Faites glisser pour réordonner",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Réordonnez ce calcul : faites-le glisser ou utilisez les flèches haut et bas",
        "Expand: {n}": "Afficher : {n}", "Expand": "Afficher", "Collapse": "Replier", "Expand this calculation": "Afficher ce calcul",
        "Collapse this calculation": "Replier ce calcul", "Expand all": "Tout afficher", "Collapse all": "Tout replier",
        "Empty every calculation": "Vider tous les calculs", "Clear all": "Tout effacer",
        "Reset layout": "Ordre d'origine", "Label: e.g. Personal taxes, Business, Discount": "Étiquette : ex. Impôts, Entreprise, Remise",
        "Label for calculation {n}": "Étiquette du calcul {n}", "Keep the current numbers under a name": "Garder les nombres actuels sous un nom",
        "Save": "Enregistrer", "Saved calculations": "Calculs enregistrés"},
),
"de": dict(
    slug="prozentrechner", lang="de", locale="de_DE", label="Deutsch", dec=",",
    title="Prozentrechner", doc_title="Prozentrechner Online Kostenlos | MES",
    desc="Kostenloser Prozentrechner: Prozent von einer Zahl, Aufschlag und Rabatt, prozentuale Veränderung und Differenz, Brüche und Verhältnisse einfach berechnen.",
    brand="MES Prozentrechner", tag="Aufschläge und Rabatte, Verhältnisse, Brüche und mehr berechnen",
    intro="Unser kostenloser Prozentrechner berechnet Prozente aller Art: Verhältnisse, Brüche, Statistiken, prozentuale Zu- oder Abnahme und prozentuale Unterschiede.",
    intro2="Ergebnisse und Formeln (klicken Sie auf „?“) werden schon beim Tippen berechnet! Dezimalzahlen können Sie mit Komma (12,5) oder Punkt (12.5) eingeben.",
    learn='Grundlagen der Prozentrechnung: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (auf Englisch)',
    share="Rechnungen teilen", answer="Ergebnis:", formula="Formel:",
    eq={1: "{A} sind wie viel Prozent von {B}?", 2: "Wie viel sind {A} % von {B}?", 3: "{A} sind {B} % von wie viel?",
        4: "Veränderung von {A} auf {B}?", 5: "Prozentualer Unterschied zwischen {A} und {B}?", 6: "Prozent des gemischten Bruchs:",
        7: "{A} x {B} %?", 8: "{A} / {B} %?", 9: "{A} um {B} % erhöhen", 10: "{A} um {B} % verringern"},
    notes_btn="Wichtige Hinweise zu unserem Prozentrechner",
    notes="""<h2 class="header2 header2--top">So berechnen Sie Prozente</h2>
		<p class="sentence">Wie viel Prozent eine Zahl von einer anderen ist: die erste durch die zweite teilen und mit 100 multiplizieren, also 15 von 60 = 15 / 60 × 100 = 25 %. Prozent von einer Zahl: die Zahl mit dem Prozentsatz multiplizieren und durch 100 teilen, also 20 % von 80 = 80 × 20 / 100 = 16.</p>
		<h3 class="header3">Aufschlag, Rabatt und prozentuale Veränderung</h3>
		<p class="sentence">Für 15 % Rabatt auf 40 € rechnen Sie 40 × (1 − 15 / 100) = 34 €. Um einen Preis um 10 % zu erhöhen, multiplizieren Sie ihn mit 1,10. Die prozentuale Veränderung von A nach B ist (B − A) / A × 100: von 50 auf 65 sind es 30 % mehr.</p>
		<h2 class="header2">Zeit sparen mit der Tastatur</h2>
		<p class="sentence">Die Ergebnisse erscheinen schon beim Tippen. Am Computer springen Sie mit der „Tab“-Taste zum nächsten Feld und mit „Umschalt + Tab“ zurück, ganz ohne Maus. Klicken Sie auf ein Ergebnis, um es zu kopieren.</p>
		<h2 class="header2">Wissenschaftliche Schreibweise</h2>
		<p class="sentence">Sehr kleine oder sehr große Ergebnisse erscheinen eventuell in wissenschaftlicher Schreibweise, damit sie ins Feld passen: eine Zahl mal 10 hoch einer negativen (kleine Zahlen) oder positiven Zahl (große Zahlen). Zum Beispiel 0,000027 = 2,7x10<sup>-5</sup> und 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Formeln der Rechnungen</h2>
		<p class="sentence">Klicken Sie auf das Fragezeichen, <span class="button-icon button-icon--off">?</span>, neben jeder Rechnung, um die Formel mit Ihren Zahlen zu sehen. Mit „+“ fügen Sie derselben Rechnung eine Zeile hinzu, und mit „Beschriftungen“ und „Speichern“ benennen und speichern Sie Ihre Rechnungen in diesem Browser.</p>""",
    js={"Copy failed": "Kopieren fehlgeschlagen", "Shared calculations loaded": "Geteilte Rechnungen geladen", "Hide labels": "Beschriftungen ausblenden",
        "Labels": "Beschriftungen", "Open '{n}'": "„{n}“ öffnen", "Opened '{n}'": "„{n}“ geöffnet", "Delete '{n}'": "„{n}“ löschen",
        "Delete saved calculation {n}": "Gespeicherte Rechnung {n} löschen", "Deleted '{n}' (click here to undo)": "„{n}“ gelöscht (hier klicken zum Rückgängigmachen)",
        "Type some numbers into a calculation first, then press Save": "Geben Sie zuerst Zahlen in eine Rechnung ein und klicken Sie dann auf Speichern",
        "Name this saved calculation (up to 20 characters):": "Name für diese Rechnung (bis zu 20 Zeichen):",
        "Replace the existing '{n}'?": "„{n}“ ersetzen?", "Saved '{n}'": "„{n}“ gespeichert", "Cleared": "Alles gelöscht",
        "Remove this row": "Diese Zeile entfernen", "Copied {n}": "Kopiert: {n}", "Update Calculations": "Rechnungen aktualisieren", "Link copied": "Link kopiert",
        "Click to copy": "Zum Kopieren klicken", "Percentage of the mixed fraction": "Prozent des gemischten Bruchs", "Drag to reorder": "Zum Sortieren ziehen",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Rechnung verschieben: ziehen oder die Pfeiltasten nach oben und unten verwenden",
        "Expand: {n}": "Aufklappen: {n}", "Expand": "Aufklappen", "Collapse": "Zuklappen", "Expand this calculation": "Diese Rechnung aufklappen",
        "Collapse this calculation": "Diese Rechnung zuklappen", "Expand all": "Alle aufklappen", "Collapse all": "Alle zuklappen",
        "Empty every calculation": "Alle Rechnungen leeren", "Clear all": "Alles löschen",
        "Reset layout": "Ursprüngliche Reihenfolge", "Label: e.g. Personal taxes, Business, Discount": "Beschriftung: z. B. Steuern, Firma, Rabatt",
        "Label for calculation {n}": "Beschriftung für Rechnung {n}", "Keep the current numbers under a name": "Aktuelle Zahlen unter einem Namen speichern",
        "Save": "Speichern", "Saved calculations": "Gespeicherte Rechnungen"},
),
"hi": dict(
    slug="percentage-calculator-hindi", lang="hi", locale="hi_IN", label="हिन्दी", dec=".",
    title="प्रतिशत कैलकुलेटर", doc_title="प्रतिशत कैलकुलेटर: ऑनलाइन मुफ़्त | MES",
    desc="मुफ़्त प्रतिशत कैलकुलेटर: किसी संख्या का प्रतिशत, बढ़ोतरी और छूट, प्रतिशत बदलाव और प्रतिशत अंतर, भिन्न और अनुपात आसानी से निकालें।",
    brand="MES का प्रतिशत कैलकुलेटर", tag="बढ़ोतरी, छूट, अनुपात, भिन्न और भी बहुत कुछ निकालें",
    intro="हमारा मुफ़्त प्रतिशत कैलकुलेटर हर तरह का प्रतिशत निकालता है: अनुपात, भिन्न, आँकड़े, प्रतिशत बढ़ोतरी या कमी, और प्रतिशत अंतर।",
    intro2="जैसे ही आप लिखते हैं, जवाब और सूत्र (“?” बटन दबाएँ) अपने-आप निकल आते हैं! दशमलव के लिए बिंदु लिखें (12.5)। देवनागरी अंक (१२.५) भी चलते हैं।",
    learn='प्रतिशत की बुनियादी बातें सीखें: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (अंग्रेज़ी में)',
    share="गणना शेयर करें", answer="उत्तर:", formula="सूत्र:", end="।",
    eq={1: "{A}, {B} का कितना प्रतिशत है?", 2: "{B} का {A}% कितना है?", 3: "{A}, किस संख्या का {B}% है?",
        4: "{A} से {B} तक कितनी बढ़ोतरी/कमी?", 5: "{A} और {B} में प्रतिशत अंतर?", 6: "मिश्र भिन्न का प्रतिशत:",
        7: "{A} x {B} % ?", 8: "{A} / {B} % ?", 9: "{A} को {B}% बढ़ाएँ", 10: "{A} को {B}% घटाएँ"},
    notes_btn="हमारे कैलकुलेटर के बारे में ज़रूरी बातें",
    notes="""<h2 class="header2 header2--top">प्रतिशत कैसे निकालें</h2>
		<p class="sentence">कोई संख्या दूसरी संख्या का कितना प्रतिशत है, यह जानने के लिए पहली संख्या को दूसरी से भाग दें और 100 से गुणा करें: 60 में 15 = 15 / 60 × 100 = 25%। किसी संख्या का प्रतिशत निकालने के लिए संख्या को प्रतिशत से गुणा करें और 100 से भाग दें: 80 का 20% = 80 × 20 / 100 = 16।</p>
		<h3 class="header3">बढ़ोतरी, छूट और प्रतिशत बदलाव</h3>
		<p class="sentence">₹400 पर 15% छूट के लिए 400 × (1 − 15 / 100) = ₹340 निकालें। किसी दाम को 10% बढ़ाने के लिए उसे 1.10 से गुणा करें। A से B तक प्रतिशत बदलाव (B − A) / A × 100 है: 50 से 65 तक 30% की बढ़ोतरी है।</p>
		<h2 class="header2">कीबोर्ड से समय बचाएँ</h2>
		<p class="sentence">जवाब लिखते-लिखते निकल आते हैं। कंप्यूटर पर “Tab” कुंजी से अगले बॉक्स में और “Shift + Tab” से पिछले बॉक्स में जाएँ, माउस की ज़रूरत नहीं। किसी जवाब पर क्लिक करें तो वह कॉपी हो जाता है।</p>
		<h2 class="header2">वैज्ञानिक संकेतन</h2>
		<p class="sentence">अगर जवाब बहुत छोटा या बहुत बड़ा हो, तो बॉक्स में समाने के लिए वह वैज्ञानिक संकेतन में दिख सकता है: एक संख्या गुणा 10 की ऋणात्मक घात (छोटी संख्याएँ) या धनात्मक घात (बड़ी संख्याएँ)। जैसे 0.000027 = 2.7x10<sup>-5</sup> और 270000 = 2.7x10<sup>5</sup>।</p>
		<h2 class="header2">गणनाओं के सूत्र</h2>
		<p class="sentence">हर गणना के पास प्रश्नचिह्न <span class="button-icon button-icon--off">?</span> पर क्लिक करें तो आपकी संख्याओं के साथ उसका सूत्र दिखेगा। “+” बटन उसी गणना में एक नई पंक्ति जोड़ता है, और “लेबल” व “सेव करें” से आप अपनी गणनाओं को नाम देकर इस ब्राउज़र में रख सकते हैं।</p>""",
    js={"Copy failed": "कॉपी नहीं हो सका", "Shared calculations loaded": "शेयर की गई गणनाएँ खुल गईं", "Hide labels": "लेबल छिपाएँ",
        "Labels": "लेबल", "Open '{n}'": "“{n}” खोलें", "Opened '{n}'": "“{n}” खुल गया", "Delete '{n}'": "“{n}” हटाएँ",
        "Delete saved calculation {n}": "सेव की गई गणना {n} हटाएँ", "Deleted '{n}' (click here to undo)": "“{n}” हटा दिया (वापस लाने के लिए यहाँ क्लिक करें)",
        "Type some numbers into a calculation first, then press Save": "पहले किसी गणना में कुछ संख्याएँ लिखें, फिर “सेव करें” दबाएँ",
        "Name this saved calculation (up to 20 characters):": "इस गणना का नाम (20 अक्षरों तक):",
        "Replace the existing '{n}'?": "पहले वाला “{n}” बदल दें?", "Saved '{n}'": "“{n}” सेव हो गया", "Cleared": "सब साफ़ हो गया",
        "Remove this row": "यह पंक्ति हटाएँ", "Copied {n}": "कॉपी हुआ: {n}", "Update Calculations": "गणनाएँ अपडेट करें", "Link copied": "लिंक कॉपी हो गया",
        "Click to copy": "कॉपी करने के लिए क्लिक करें", "Percentage of the mixed fraction": "मिश्र भिन्न का प्रतिशत", "Drag to reorder": "क्रम बदलने के लिए खींचें",
        "Reorder this calculation: drag, or use the up and down arrow keys": "इस गणना का क्रम बदलें: खींचें या ऊपर-नीचे तीर कुंजियाँ दबाएँ",
        "Expand: {n}": "खोलें: {n}", "Expand": "खोलें", "Collapse": "समेटें", "Expand this calculation": "यह गणना खोलें",
        "Collapse this calculation": "यह गणना समेटें", "Expand all": "सब खोलें", "Collapse all": "सब समेटें",
        "Empty every calculation": "हर गणना खाली करें", "Clear all": "सब साफ़ करें",
        "Reset layout": "मूल क्रम", "Label: e.g. Personal taxes, Business, Discount": "लेबल: जैसे टैक्स, कारोबार, छूट",
        "Label for calculation {n}": "गणना {n} का लेबल", "Keep the current numbers under a name": "अभी की संख्याओं को एक नाम से रखें",
        "Save": "सेव करें", "Saved calculations": "सेव की गई गणनाएँ"},
),
"vi": dict(
    slug="tinh-phan-tram", lang="vi", locale="vi_VN", label="Tiếng Việt", dec=",",
    title="Máy Tính Phần Trăm", doc_title="Máy Tính Phần Trăm Online Miễn Phí | MES",
    desc="Máy tính phần trăm miễn phí: tính phần trăm của một số, tăng giá và giảm giá, phần trăm thay đổi, chênh lệch phần trăm, phân số và tỉ lệ.",
    brand="MES Máy Tính Phần Trăm", tag="Tính tăng, giảm, tỉ lệ, phân số và nhiều hơn nữa",
    intro="Máy tính phần trăm miễn phí của chúng tôi tính mọi loại phần trăm: tỉ lệ, phân số, thống kê, phần trăm tăng hoặc giảm, và chênh lệch phần trăm.",
    intro2="Kết quả và công thức (bấm nút “?”) được tính ngay khi bạn gõ! Bạn có thể viết số thập phân bằng dấu phẩy (12,5) hoặc dấu chấm (12.5).",
    learn='Tìm hiểu cơ bản về phần trăm: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (tiếng Anh)',
    share="Chia sẻ phép tính", answer="Kết quả:", formula="Công thức:",
    eq={1: "{A} là bao nhiêu phần trăm của {B}?", 2: "{A} % của {B} là bao nhiêu?", 3: "{A} là {B} % của số nào?",
        4: "Tăng/giảm bao nhiêu từ {A} đến {B}?", 5: "Chênh lệch phần trăm giữa {A} và {B}?", 6: "Phần trăm của hỗn số:",
        7: "{A} x {B} %?", 8: "{A} / {B} %?", 9: "Tăng {A} thêm {B} %", 10: "Giảm {A} đi {B} %"},
    notes_btn="Lưu ý quan trọng về máy tính của chúng tôi",
    notes="""<h2 class="header2 header2--top">Cách tính phần trăm</h2>
		<p class="sentence">Để biết một số bằng bao nhiêu phần trăm của số khác, hãy chia số thứ nhất cho số thứ hai rồi nhân với 100: 15 trên 60 là 15 / 60 × 100 = 25 %. Để tính phần trăm của một số, nhân số đó với số phần trăm rồi chia cho 100: 20 % của 80 là 80 × 20 / 100 = 16.</p>
		<h3 class="header3">Tăng giá, giảm giá và phần trăm thay đổi</h3>
		<p class="sentence">Để giảm 15 % cho món hàng 400.000 ₫, tính 400.000 × (1 − 15 / 100) = 340.000 ₫. Để tăng giá 10 %, nhân giá với 1,10. Phần trăm thay đổi từ A đến B là (B − A) / A × 100: từ 50 lên 65 là tăng 30 %.</p>
		<h2 class="header2">Tiết kiệm thời gian với bàn phím</h2>
		<p class="sentence">Kết quả được tính ngay khi bạn gõ. Trên máy tính, nhấn phím “Tab” để sang ô tiếp theo và “Shift + Tab” để quay lại ô trước, không cần chuột. Bấm vào một kết quả để sao chép.</p>
		<h2 class="header2">Ký hiệu khoa học</h2>
		<p class="sentence">Nếu kết quả rất nhỏ hoặc rất lớn, nó có thể hiện ở dạng ký hiệu khoa học cho vừa ô: một số nhân với 10 mũ âm (số nhỏ) hoặc mũ dương (số lớn). Ví dụ: 0,000027 = 2,7x10<sup>-5</sup> và 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Công thức của các phép tính</h2>
		<p class="sentence">Bấm vào dấu hỏi <span class="button-icon button-icon--off">?</span> bên cạnh mỗi phép tính để xem công thức với các số của bạn. Nút “+” thêm một dòng mới cho cùng phép tính, còn “Nhãn” và “Lưu” giúp bạn đặt tên và lưu phép tính trong trình duyệt này.</p>""",
    js={"Copy failed": "Không sao chép được", "Shared calculations loaded": "Đã mở các phép tính được chia sẻ", "Hide labels": "Ẩn nhãn",
        "Labels": "Nhãn", "Open '{n}'": "Mở “{n}”", "Opened '{n}'": "Đã mở “{n}”", "Delete '{n}'": "Xóa “{n}”",
        "Delete saved calculation {n}": "Xóa phép tính đã lưu {n}", "Deleted '{n}' (click here to undo)": "Đã xóa “{n}” (bấm vào đây để hoàn tác)",
        "Type some numbers into a calculation first, then press Save": "Hãy nhập vài số vào một phép tính trước, rồi bấm Lưu",
        "Name this saved calculation (up to 20 characters):": "Đặt tên cho phép tính này (tối đa 20 ký tự):",
        "Replace the existing '{n}'?": "Thay thế “{n}”?", "Saved '{n}'": "Đã lưu “{n}”", "Cleared": "Đã xóa hết",
        "Remove this row": "Xóa dòng này", "Copied {n}": "Đã sao chép: {n}", "Update Calculations": "Cập nhật phép tính", "Link copied": "Đã sao chép liên kết",
        "Click to copy": "Bấm để sao chép", "Percentage of the mixed fraction": "Phần trăm của hỗn số", "Drag to reorder": "Kéo để sắp xếp",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Sắp xếp phép tính này: kéo thả, hoặc dùng phím mũi tên lên và xuống",
        "Expand: {n}": "Mở rộng: {n}", "Expand": "Mở rộng", "Collapse": "Thu gọn", "Expand this calculation": "Mở rộng phép tính này",
        "Collapse this calculation": "Thu gọn phép tính này", "Expand all": "Mở rộng tất cả", "Collapse all": "Thu gọn tất cả",
        "Empty every calculation": "Xóa trống mọi phép tính", "Clear all": "Xóa tất cả",
        "Reset layout": "Thứ tự ban đầu", "Label: e.g. Personal taxes, Business, Discount": "Nhãn: ví dụ Thuế, Kinh doanh, Giảm giá",
        "Label for calculation {n}": "Nhãn cho phép tính {n}", "Keep the current numbers under a name": "Lưu các số hiện tại với một cái tên",
        "Save": "Lưu", "Saved calculations": "Phép tính đã lưu"},
),
"tr": dict(
    slug="yuzde-hesaplama", lang="tr", locale="tr_TR", label="Türkçe", dec=",",
    title="Yüzde Hesaplama", doc_title="Yüzde Hesaplama Aracı: Ücretsiz ve Online | MES",
    desc="Ücretsiz yüzde hesaplama aracı: bir sayının yüzdesi, zam ve indirim, yüzde değişim, yüzde fark, kesirler ve oranlar kolayca hesaplanır.",
    brand="MES Yüzde Hesaplama", tag="Zam, indirim, oran, kesir ve daha fazlasını hesaplayın",
    intro="Ücretsiz yüzde hesaplama aracımız her türlü yüzdeyi hesaplar: oranlar, kesirler, istatistikler, yüzde artış veya azalış ve yüzde fark.",
    intro2="Sonuçlar ve formüller (“?” düğmesine basın) siz yazarken otomatik hesaplanır! Ondalık sayıları virgülle (12,5) ya da noktayla (12.5) yazabilirsiniz.",
    learn='Yüzde hesaplamanın temelleri: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (İngilizce)',
    share="Hesaplamaları paylaş", answer="Sonuç:", formula="Formül:",
    eq={1: "{A}, {B} sayısının yüzde kaçıdır?", 2: "{B} sayısının yüzde {A} kadarı kaçtır?", 3: "{A}, hangi sayının yüzde {B} kadarıdır?",
        4: "{A} değerinden {B} değerine yüzde değişim?", 5: "{A} ile {B} arasındaki yüzde fark?", 6: "Tam sayılı kesrin yüzdesi:",
        7: "{A} x %{B} ?", 8: "{A} / %{B} ?", 9: "{A} değerini yüzde {B} artır", 10: "{A} değerini yüzde {B} azalt"},
    notes_btn="Yüzde hesaplama aracımız hakkında önemli notlar",
    notes="""<h2 class="header2 header2--top">Yüzde nasıl hesaplanır?</h2>
		<p class="sentence">Bir sayının diğerinin yüzde kaçı olduğunu bulmak için birinci sayıyı ikinciye bölün ve 100 ile çarpın: 15, 60 sayısının 15 / 60 × 100 = %25'idir. Bir sayının yüzdesini bulmak için sayıyı yüzde değeriyle çarpın ve 100'e bölün: 80'in %20'si 80 × 20 / 100 = 16 eder.</p>
		<h3 class="header3">Zam, indirim ve yüzde değişim</h3>
		<p class="sentence">400 TL'lik bir ürüne %15 indirim için 400 × (1 − 15 / 100) = 340 TL hesaplayın. Bir fiyata %10 zam yapmak için fiyatı 1,10 ile çarpın. A'dan B'ye yüzde değişim (B − A) / A × 100 formülüyle bulunur: 50'den 65'e %30 artış vardır.</p>
		<h2 class="header2">Klavyeyle zaman kazanın</h2>
		<p class="sentence">Sonuçlar siz yazarken hesaplanır. Bilgisayarda “Tab” tuşuyla sonraki kutuya, “Shift + Tab” ile önceki kutuya geçebilirsiniz; fareye gerek yok. Bir sonuca tıklayınca kopyalanır.</p>
		<h2 class="header2">Bilimsel gösterim</h2>
		<p class="sentence">Sonuç çok küçük ya da çok büyükse kutuya sığması için bilimsel gösterimle yazılabilir: bir sayının 10'un negatif (küçük sayılar) veya pozitif (büyük sayılar) kuvvetiyle çarpımı. Örneğin 0,000027 = 2,7x10<sup>-5</sup> ve 270000 = 2,7x10<sup>5</sup>.</p>
		<h2 class="header2">Hesaplamaların formülleri</h2>
		<p class="sentence">Her hesaplamanın yanındaki soru işaretine, <span class="button-icon button-icon--off">?</span>, tıklayarak formülü kendi sayılarınızla görün. “+” düğmesi aynı hesaplamaya yeni bir satır ekler; “Etiketler” ve “Kaydet” ile hesaplamalarınıza ad verip bu tarayıcıda saklayabilirsiniz.</p>""",
    js={"Copy failed": "Kopyalanamadı", "Shared calculations loaded": "Paylaşılan hesaplamalar yüklendi", "Hide labels": "Etiketleri gizle",
        "Labels": "Etiketler", "Open '{n}'": "Aç: “{n}”", "Opened '{n}'": "Açıldı: “{n}”", "Delete '{n}'": "Sil: “{n}”",
        "Delete saved calculation {n}": "{n}. kayıtlı hesaplamayı sil", "Deleted '{n}' (click here to undo)": "Silindi: “{n}” (geri almak için buraya tıklayın)",
        "Type some numbers into a calculation first, then press Save": "Önce bir hesaplamaya birkaç sayı girin, sonra Kaydet'e basın",
        "Name this saved calculation (up to 20 characters):": "Bu hesaplamaya bir ad verin (en fazla 20 karakter):",
        "Replace the existing '{n}'?": "“{n}” adlı kayıt değiştirilsin mi?", "Saved '{n}'": "Kaydedildi: “{n}”", "Cleared": "Hepsi temizlendi",
        "Remove this row": "Bu satırı kaldır", "Copied {n}": "Kopyalandı: {n}", "Update Calculations": "Hesaplamaları güncelle", "Link copied": "Bağlantı kopyalandı",
        "Click to copy": "Kopyalamak için tıklayın", "Percentage of the mixed fraction": "Tam sayılı kesrin yüzdesi", "Drag to reorder": "Sırayı değiştirmek için sürükleyin",
        "Reorder this calculation: drag, or use the up and down arrow keys": "Bu hesaplamanın sırasını değiştirin: sürükleyin ya da yukarı ve aşağı ok tuşlarını kullanın",
        "Expand: {n}": "Aç: {n}", "Expand": "Aç", "Collapse": "Daralt", "Expand this calculation": "Bu hesaplamayı aç",
        "Collapse this calculation": "Bu hesaplamayı daralt", "Expand all": "Tümünü aç", "Collapse all": "Tümünü daralt",
        "Empty every calculation": "Tüm hesaplamaları boşalt", "Clear all": "Tümünü temizle",
        "Reset layout": "Orijinal sıra", "Label: e.g. Personal taxes, Business, Discount": "Etiket: örn. Vergiler, İş, İndirim",
        "Label for calculation {n}": "{n}. hesaplamanın etiketi", "Keep the current numbers under a name": "Şu anki sayıları bir adla sakla",
        "Save": "Kaydet", "Saved calculations": "Kayıtlı hesaplamalar"},
),
"ja": dict(
    slug="percent-keisan", lang="ja", locale="ja_JP", label="日本語", dec=".",
    title="パーセント計算機", doc_title="パーセント計算機（無料・オンライン）| MES",
    desc="無料のパーセント計算機。ある数の何%、何パーセントか、値上げや割引、増減率、パーセントの差、分数や割合を、入力するだけでかんたんに計算できます。計算式も表示し、数字はこのブラウザに保存されます。",
    brand="MESのパーセント計算機", tag="値上げ・割引・割合・分数などをかんたん計算",
    intro="無料のパーセント計算機で、割合、分数、統計、増加率・減少率、パーセントの差など、あらゆるパーセントを計算できます。",
    intro2="入力するとすぐに答えと計算式（「?」ボタン）が表示されます。小数はピリオドで入力してください（12.5）。全角の数字でも入力できます。",
    learn='パーセントの基本：<a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a>（英語）',
    share="計算を共有", answer="答え：", formula="計算式：", end="。",
    eq={1: "{A} は {B} の何%？", 2: "{B} の {A}% はいくつ？", 3: "{A} は何の {B}%？",
        4: "{A} から {B} への増減率は？", 5: "{A} と {B} のパーセントの差は？", 6: "帯分数のパーセント：",
        7: "{A} × {B}% は？", 8: "{A} ÷ {B}% は？", 9: "{A} を {B}% 増やす", 10: "{A} を {B}% 減らす"},
    notes_btn="パーセント計算機の使い方と注意点",
    notes="""<h2 class="header2 header2--top">パーセントの計算方法</h2>
		<p class="sentence">ある数が別の数の何%かを求めるには、前の数を後の数で割って100を掛けます。60に対する15は 15 / 60 × 100 = 25%です。ある数の何%かを求めるには、その数にパーセントを掛けて100で割ります。80の20%は 80 × 20 / 100 = 16です。</p>
		<h3 class="header3">値上げ・割引・増減率</h3>
		<p class="sentence">4,000円の商品を15%引きにするには 4000 × (1 − 15 / 100) = 3,400円と計算します。価格を10%上げるには1.10を掛けます。AからBへの増減率は (B − A) / A × 100 で、50から65なら30%の増加です。</p>
		<h2 class="header2">キーボードで時間を節約</h2>
		<p class="sentence">答えは入力と同時に計算されます。パソコンでは「Tab」キーで次の欄へ、「Shift + Tab」で前の欄へマウスなしで移動できます。答えをクリックするとコピーされます。</p>
		<h2 class="header2">指数表記</h2>
		<p class="sentence">答えがとても小さい、またはとても大きいときは、欄に収まるよう指数表記になることがあります。10の負のべき（小さい数）や正のべき（大きい数）を掛けた形です。例：0.000027 = 2.7x10<sup>-5</sup>、270000 = 2.7x10<sup>5</sup>。</p>
		<h2 class="header2">計算式を見る</h2>
		<p class="sentence">各計算の横にある <span class="button-icon button-icon--off">?</span> をクリックすると、入力した数での計算式が表示されます。「+」ボタンで同じ計算の行を追加でき、「ラベル」と「保存」で計算に名前を付けてこのブラウザに保存できます。</p>""",
    js={"Copy failed": "コピーできませんでした", "Shared calculations loaded": "共有された計算を読み込みました", "Hide labels": "ラベルを隠す",
        "Labels": "ラベル", "Open '{n}'": "「{n}」を開く", "Opened '{n}'": "「{n}」を開きました", "Delete '{n}'": "「{n}」を削除",
        "Delete saved calculation {n}": "保存した計算 {n} を削除", "Deleted '{n}' (click here to undo)": "「{n}」を削除しました（ここをクリックで元に戻す）",
        "Type some numbers into a calculation first, then press Save": "まず計算に数字を入力してから「保存」を押してください",
        "Name this saved calculation (up to 20 characters):": "この計算の名前（20文字まで）：",
        "Replace the existing '{n}'?": "「{n}」を上書きしますか？", "Saved '{n}'": "「{n}」を保存しました", "Cleared": "すべてクリアしました",
        "Remove this row": "この行を削除", "Copied {n}": "コピーしました：{n}", "Update Calculations": "計算を更新", "Link copied": "リンクをコピーしました",
        "Click to copy": "クリックでコピー", "Percentage of the mixed fraction": "帯分数のパーセント", "Drag to reorder": "ドラッグで並べ替え",
        "Reorder this calculation: drag, or use the up and down arrow keys": "この計算を並べ替え：ドラッグするか上下の矢印キーを使います",
        "Expand: {n}": "開く：{n}", "Expand": "開く", "Collapse": "たたむ", "Expand this calculation": "この計算を開く",
        "Collapse this calculation": "この計算をたたむ", "Expand all": "すべて開く", "Collapse all": "すべてたたむ",
        "Empty every calculation": "すべての計算を空にする", "Clear all": "すべてクリア",
        "Reset layout": "元の順番", "Label: e.g. Personal taxes, Business, Discount": "ラベル：例 税金、仕事、割引",
        "Label for calculation {n}": "計算 {n} のラベル", "Keep the current numbers under a name": "今の数字に名前を付けて保存",
        "Save": "保存", "Saved calculations": "保存した計算"},
),
"ar": dict(
    slug="hasibat-nisba-mawiya", lang="ar", locale="ar_AR", label="العربية", dec=".", rtl=True,
    title="حاسبة النسبة المئوية", doc_title="حاسبة النسبة المئوية أونلاين مجانًا | MES",
    desc="حاسبة نسبة مئوية مجانية: احسب نسبة مئوية من عدد، والزيادة والخصم، ونسبة التغير، والفرق المئوي، والكسور والنسب بسهولة.",
    brand="حاسبة النسبة المئوية من MES", tag="احسب الزيادة والخصم والنسب والكسور والمزيد",
    intro="تحسب حاسبة النسبة المئوية المجانية كل أنواع النسب: النسب والكسور والإحصاءات ونسبة الزيادة أو النقصان والفرق المئوي.",
    intro2="تظهر النتائج والصيغ (اضغط زر «?») تلقائيًا أثناء الكتابة! اكتب الكسور العشرية بنقطة (12.5). ويمكنك أيضًا كتابة الأرقام العربية مثل ١٢.٥.",
    learn='تعلّم أساسيات النسب المئوية: <a class="link" href="/percentagecalculator/how-do-you-calculate-percentages">How to Calculate Percentages</a> (بالإنجليزية)',
    share="مشاركة الحسابات", answer="النتيجة:", formula="الصيغة:",
    eq={1: "كم نسبة {A} من {B}؟", 2: "كم يساوي {A}% من {B}؟", 3: "{A} هي {B}% من أي عدد؟",
        4: "الزيادة/النقصان من {A} إلى {B}؟", 5: "الفرق المئوي بين {A} و {B}؟", 6: "النسبة المئوية للعدد الكسري:",
        7: "{A} × {B}%؟", 8: "{A} ÷ {B}%؟", 9: "زد {A} بنسبة {B}%", 10: "أنقص {A} بنسبة {B}%"},
    notes_btn="ملاحظات مهمة عن الحاسبة",
    notes="""<h2 class="header2 header2--top">كيف تحسب النسبة المئوية</h2>
		<p class="sentence">لمعرفة نسبة عدد من عدد آخر، اقسم العدد الأول على الثاني ثم اضرب في 100: نسبة 15 من 60 هي <span dir="ltr">15 / 60 × 100 = 25%</span>. ولحساب نسبة مئوية من عدد، اضرب العدد في النسبة ثم اقسم على 100: 20% من 80 هي <span dir="ltr">80 × 20 / 100 = 16</span>.</p>
		<h3 class="header3">الزيادة والخصم ونسبة التغير</h3>
		<p class="sentence">لخصم 15% من سعر 400 ريال، احسب <span dir="ltr">400 × (1 − 15 / 100) = 340</span> ريالًا. ولزيادة سعر بنسبة 10%، اضربه في 1.10. ونسبة التغير من A إلى B هي <span dir="ltr">(B − A) / A × 100</span>: من 50 إلى 65 زيادة بنسبة 30%.</p>
		<h2 class="header2">وفّر الوقت باستخدام لوحة المفاتيح</h2>
		<p class="sentence">تُحسب النتائج أثناء الكتابة. على الكمبيوتر، انتقل إلى الخانة التالية بمفتاح «Tab» وارجع إلى السابقة بـ«Shift + Tab» دون استخدام الفأرة. انقر على أي نتيجة لنسخها.</p>
		<h2 class="header2">الترميز العلمي</h2>
		<p class="sentence">إذا كانت النتيجة صغيرة جدًا أو كبيرة جدًا فقد تظهر بالترميز العلمي لتتسع لها الخانة: عدد مضروب في 10 مرفوعة لأس سالب (للأعداد الصغيرة) أو موجب (للأعداد الكبيرة). مثلًا <span dir="ltr">0.000027 = 2.7x10<sup>-5</sup></span> و<span dir="ltr">270000 = 2.7x10<sup>5</sup></span>.</p>
		<h2 class="header2">صيغ الحسابات</h2>
		<p class="sentence">انقر على علامة الاستفهام <span class="button-icon button-icon--off">?</span> بجانب كل حساب لترى صيغته بأعدادك. يضيف زر «+» سطرًا جديدًا للحساب نفسه، ويتيح لك «التسميات» و«حفظ» تسمية حساباتك وحفظها في هذا المتصفح.</p>""",
    js={"Copy failed": "تعذّر النسخ", "Shared calculations loaded": "تم تحميل الحسابات المشتركة", "Hide labels": "إخفاء التسميات",
        "Labels": "التسميات", "Open '{n}'": "فتح «{n}»", "Opened '{n}'": "تم فتح «{n}»", "Delete '{n}'": "حذف «{n}»",
        "Delete saved calculation {n}": "حذف الحساب المحفوظ {n}", "Deleted '{n}' (click here to undo)": "تم حذف «{n}» (انقر هنا للتراجع)",
        "Type some numbers into a calculation first, then press Save": "اكتب بعض الأعداد في أحد الحسابات أولًا، ثم اضغط «حفظ»",
        "Name this saved calculation (up to 20 characters):": "اسم هذا الحساب (حتى 20 حرفًا):",
        "Replace the existing '{n}'?": "استبدال «{n}»؟", "Saved '{n}'": "تم حفظ «{n}»", "Cleared": "تم مسح الكل",
        "Remove this row": "إزالة هذا السطر", "Copied {n}": "تم النسخ: {n}", "Update Calculations": "تحديث الحسابات", "Link copied": "تم نسخ الرابط",
        "Click to copy": "انقر للنسخ", "Percentage of the mixed fraction": "النسبة المئوية للعدد الكسري", "Drag to reorder": "اسحب لإعادة الترتيب",
        "Reorder this calculation: drag, or use the up and down arrow keys": "أعد ترتيب هذا الحساب: اسحبه أو استخدم مفتاحي السهم لأعلى ولأسفل",
        "Expand: {n}": "عرض: {n}", "Expand": "عرض", "Collapse": "طي", "Expand this calculation": "عرض هذا الحساب",
        "Collapse this calculation": "طي هذا الحساب", "Expand all": "عرض الكل", "Collapse all": "طي الكل",
        "Empty every calculation": "إفراغ كل الحسابات", "Clear all": "مسح الكل",
        "Reset layout": "الترتيب الأصلي", "Label: e.g. Personal taxes, Business, Discount": "تسمية: مثل الضرائب، العمل، الخصم",
        "Label for calculation {n}": "تسمية الحساب {n}", "Keep the current numbers under a name": "احفظ الأعداد الحالية باسم",
        "Save": "حفظ", "Saved calculations": "الحسابات المحفوظة"},
),
}
# "Type it in words" box per language (2026-10-24): main_js/mes-ask.js reads these phrasings with MESAsk.percent(text, code)
# (English phrasings work too). Every example here is checked in tool_apps_src/mes-ask-tests.js: keep the two in step.
ASK = {
"es": dict(label="Escríbelo con palabras", button="Rellenar",
    placeholder="p. ej. cuánto es el 15 % de 80, 20 es qué porcentaje de 80, aumentar 80 en un 15 %",
    examples=["cuánto es el 15 % de 80", "20 es qué porcentaje de 80", "15 es el 30 % de qué número", "variación porcentual de 50 a 75", "aumentar 80 en un 15 %", "20 % de descuento en 60"],
    unsure="No sé qué cálculo es. Prueba:", filled="Rellenado <b>{name}</b> con {a} y {b}", answer=": resultado <b>{ans}</b>"),
"pt": dict(label="Escreva com palavras", button="Preencher",
    placeholder="ex. quanto é 15% de 80, 20 é quantos por cento de 80, aumentar 80 em 15%",
    examples=["quanto é 15% de 80", "20 é quantos por cento de 80", "15 é 30% de quanto", "variação percentual de 50 para 75", "aumentar 80 em 15%", "20% de desconto em 60"],
    unsure="Não sei qual é esse cálculo. Tente:", filled="Preenchido <b>{name}</b> com {a} e {b}", answer=": resultado <b>{ans}</b>"),
"id": dict(label="Ketik dengan kata-kata", button="Isi",
    placeholder="mis. berapa 15% dari 80, 20 adalah berapa persen dari 80, naikkan 80 sebesar 15%",
    examples=["berapa 15% dari 80", "20 adalah berapa persen dari 80", "15 adalah 30% dari berapa", "kenaikan dari 50 menjadi 75", "naikkan 80 sebesar 15%", "diskon 20% dari 60"],
    unsure="Belum jelas perhitungan yang mana. Coba:", filled="Terisi <b>{name}</b> dengan {a} dan {b}", answer=": hasil <b>{ans}</b>"),
"fr": dict(label="Écrivez votre calcul en mots", button="Remplir",
    placeholder="ex. combien font 15 % de 80, 20 représente quel pourcentage de 80, augmenter 80 de 15 %",
    examples=["combien font 15 % de 80", "20 représente quel pourcentage de 80", "15 représente 30 % de quel nombre", "évolution de 50 à 75", "augmenter 80 de 15 %", "remise de 20 % sur 60"],
    unsure="Je ne reconnais pas ce calcul. Essayez :", filled="Calcul rempli : <b>{name}</b> avec {a} et {b}", answer=" : résultat <b>{ans}</b>"),
"de": dict(label="In Worten eingeben", button="Ausfüllen",
    placeholder="z. B. wie viel sind 15 % von 80, 20 sind wie viel Prozent von 80, 80 um 15 % erhöhen",
    examples=["wie viel sind 15 % von 80", "20 sind wie viel Prozent von 80", "15 sind 30 % von wie viel", "Veränderung von 50 auf 75", "80 um 15 % erhöhen", "20 % Rabatt auf 60"],
    unsure="Diese Rechnung kenne ich nicht. Versuchen Sie:", filled="Ausgefüllt: <b>{name}</b> mit {a} und {b}", answer=": Ergebnis <b>{ans}</b>"),
"hi": dict(label="शब्दों में लिखें", button="भरें",
    placeholder="जैसे 80 का 15% कितना है, 20, 80 का कितना प्रतिशत है, 80 को 15% बढ़ाएँ",
    examples=["80 का 15% कितना है", "20, 80 का कितना प्रतिशत है", "15, किस संख्या का 30% है", "50 से 75 तक प्रतिशत बदलाव", "80 को 15% बढ़ाएँ", "60 पर 20% छूट"],
    unsure="यह कौन-सी गणना है, समझ नहीं आया। ऐसे लिखकर देखें:", filled="<b>{name}</b> में {a} और {b} भर दिए", answer=", उत्तर <b>{ans}</b>"),
"vi": dict(label="Gõ bằng lời", button="Điền",
    placeholder="vd. 15% của 80 là bao nhiêu, 20 là bao nhiêu phần trăm của 80, tăng 80 thêm 15%",
    examples=["15% của 80 là bao nhiêu", "20 là bao nhiêu phần trăm của 80", "15 là 30% của số nào", "phần trăm thay đổi từ 50 đến 75", "tăng 80 thêm 15%", "giảm giá 20% cho 60"],
    unsure="Chưa nhận ra phép tính này. Hãy thử:", filled="Đã điền <b>{name}</b> với {a} và {b}", answer=": kết quả <b>{ans}</b>"),
"tr": dict(label="Kelimelerle yazın", button="Doldur",
    placeholder="örn. 80'in yüzde 15'i kaç, 20, 80'in yüzde kaçı, 80'e yüzde 15 zam",
    examples=["80'in yüzde 15'i kaç", "20, 80'in yüzde kaçıdır", "15 hangi sayının yüzde 30'u", "50'den 75'e yüzde değişim", "80'e yüzde 15 zam", "60 TL'ye yüzde 20 indirim"],
    unsure="Bu hesaplamayı tanıyamadım. Şöyle deneyin:", filled="Dolduruldu: <b>{name}</b>, {a} ve {b}", answer=", sonuç <b>{ans}</b>"),
"ja": dict(label="言葉で入力", button="入力",
    placeholder="例：80の15%はいくつ、20は80の何%、80を15%増やす",
    examples=["80の15%はいくつ", "20は80の何%", "15は何の30%", "50から75への増減率", "80を15%増やす", "60円の20%引き"],
    unsure="どの計算かわかりませんでした。次のように入力してみてください：", filled="<b>{name}</b> に {a} と {b} を入力しました", answer="。答えは <b>{ans}</b>"),
"ar": dict(label="اكتب سؤالك بالكلمات", button="املأ",
    placeholder="مثل: كم يساوي 15% من 80، كم نسبة 20 من 80، زد 80 بنسبة 15%",
    examples=["كم يساوي 15% من 80", "كم نسبة 20 من 80", "15 هي 30% من أي عدد", "نسبة التغير من 50 إلى 75", "زد 80 بنسبة 15%", "خصم 20% على 60"],
    unsure="لم أتعرف على هذا الحساب. جرّب:", filled="تم ملء <b>{name}</b> بالعددين {a} و{b}", answer="، والنتيجة <b>{ans}</b>"),
}

# Speaker button next to each Answer (2026-12-01): the sentence read aloud per calculation ({A} {B} {C} = inputs, {R} = answer;
# "4-" = a decrease, "40" = no change) + the button / toolbar strings. js/percentagecalculator.js has the English ones.
SAY = {
"es": {1: "{A} es el {R} de {B}.", 2: "El {A} % de {B} es {R}.", 3: "{A} es el {B} % de {R}.",
       4: "De {A} a {B} hay un aumento del {R}.", "4-": "De {A} a {B} hay una disminución del {R}.", "40": "De {A} a {B} no hay cambio.",
       5: "La diferencia porcentual entre {A} y {B} es del {R}.", 6: "{A} y {B} sobre {C} es el {R}.",
       7: "{A} por el {B} % es {R}.", 8: "{A} dividido entre el {B} % es {R}.",
       9: "Aumentar {A} en un {B} % da {R}.", 10: "Disminuir {A} en un {B} % da {R}."},
"pt": {1: "{A} é {R} de {B}.", 2: "{A}% de {B} é {R}.", 3: "{A} é {B}% de {R}.",
       4: "De {A} para {B} há um aumento de {R}.", "4-": "De {A} para {B} há uma redução de {R}.", "40": "De {A} para {B} não há variação.",
       5: "A diferença percentual entre {A} e {B} é de {R}.", 6: "{A} e {B} sobre {C} é {R}.",
       7: "{A} vezes {B}% é {R}.", 8: "{A} dividido por {B}% é {R}.",
       9: "Aumentar {A} em {B}% dá {R}.", 10: "Diminuir {A} em {B}% dá {R}."},
"id": {1: "{A} adalah {R} dari {B}.", 2: "{A}% dari {B} adalah {R}.", 3: "{A} adalah {B}% dari {R}.",
       4: "Dari {A} ke {B} naik {R}.", "4-": "Dari {A} ke {B} turun {R}.", "40": "Dari {A} ke {B} tidak berubah.",
       5: "Selisih persentase antara {A} dan {B} adalah {R}.", 6: "{A} dan {B} per {C} adalah {R}.",
       7: "{A} kali {B}% adalah {R}.", 8: "{A} dibagi {B}% adalah {R}.",
       9: "{A} dinaikkan {B}% menjadi {R}.", 10: "{A} diturunkan {B}% menjadi {R}."},
"fr": {1: "{A} représente {R} de {B}.", 2: "{A} % de {B} font {R}.", 3: "{A} représente {B} % de {R}.",
       4: "De {A} à {B}, c'est une hausse de {R}.", "4-": "De {A} à {B}, c'est une baisse de {R}.", "40": "De {A} à {B}, il n'y a aucun changement.",
       5: "L'écart en pourcentage entre {A} et {B} est de {R}.", 6: "{A} et {B} sur {C} font {R}.",
       7: "{A} fois {B} % font {R}.", 8: "{A} divisé par {B} % font {R}.",
       9: "Augmenter {A} de {B} % donne {R}.", 10: "Diminuer {A} de {B} % donne {R}."},
"de": {1: "{A} sind {R} von {B}.", 2: "{A} % von {B} sind {R}.", 3: "{A} sind {B} % von {R}.",
       4: "Von {A} auf {B} ist eine Steigerung um {R}.", "4-": "Von {A} auf {B} ist ein Rückgang um {R}.", "40": "Von {A} auf {B} gibt es keine Veränderung.",
       5: "Der prozentuale Unterschied zwischen {A} und {B} beträgt {R}.", 6: "{A} und {B} durch {C} sind {R}.",
       7: "{A} mal {B} % sind {R}.", 8: "{A} geteilt durch {B} % sind {R}.",
       9: "{A} um {B} % erhöht ergibt {R}.", 10: "{A} um {B} % verringert ergibt {R}."},
"hi": {1: "{A}, {B} का {R} है।", 2: "{B} का {A}% {R} है।", 3: "{A}, {R} का {B}% है।",
       4: "{A} से {B} तक {R} की बढ़ोतरी है।", "4-": "{A} से {B} तक {R} की कमी है।", "40": "{A} से {B} तक कोई बदलाव नहीं है।",
       5: "{A} और {B} में प्रतिशत अंतर {R} है।", 6: "{A} पूर्णांक {B} बटा {C}, {R} है।",
       7: "{A} गुणा {B}% {R} है।", 8: "{A} भाग {B}% {R} है।",
       9: "{A} को {B}% बढ़ाने पर {R} मिलता है।", 10: "{A} को {B}% घटाने पर {R} मिलता है।"},
"vi": {1: "{A} bằng {R} của {B}.", 2: "{A}% của {B} là {R}.", 3: "{A} là {B}% của {R}.",
       4: "Từ {A} đến {B} là tăng {R}.", "4-": "Từ {A} đến {B} là giảm {R}.", "40": "Từ {A} đến {B} không thay đổi.",
       5: "Chênh lệch phần trăm giữa {A} và {B} là {R}.", 6: "{A} và {B} phần {C} bằng {R}.",
       7: "{A} nhân {B}% bằng {R}.", 8: "{A} chia {B}% bằng {R}.",
       9: "Tăng {A} thêm {B}% được {R}.", 10: "Giảm {A} đi {B}% được {R}."},
"tr": {1: "{A}, {B} sayısının {R} kadarıdır.", 2: "{B} sayısının yüzde {A} kadarı {R} eder.", 3: "{A}, {R} sayısının yüzde {B} kadarıdır.",
       4: "{A} değerinden {B} değerine {R} artış var.", "4-": "{A} değerinden {B} değerine {R} azalış var.", "40": "{A} değerinden {B} değerine değişim yok.",
       5: "{A} ile {B} arasındaki yüzde fark {R}.", 6: "{A} tam {B} bölü {C}, {R} eder.",
       7: "{A} çarpı yüzde {B}, {R} eder.", 8: "{A} bölü yüzde {B}, {R} eder.",
       9: "{A} değeri yüzde {B} artınca {R} olur.", 10: "{A} değeri yüzde {B} azalınca {R} olur."},
"ja": {1: "{A} は {B} の {R} です。", 2: "{B} の {A}% は {R} です。", 3: "{A} は {R} の {B}% です。",
       4: "{A} から {B} は {R} の増加です。", "4-": "{A} から {B} は {R} の減少です。", "40": "{A} から {B} は変化なしです。",
       5: "{A} と {B} のパーセントの差は {R} です。", 6: "{A} と {C} 分の {B} は {R} です。",
       7: "{A} かける {B}% は {R} です。", 8: "{A} わる {B}% は {R} です。",
       9: "{A} を {B}% 増やすと {R} です。", 10: "{A} を {B}% 減らすと {R} です。"},
"ar": {1: "نسبة {A} من {B} هي {R}.", 2: "{A}% من {B} تساوي {R}.", 3: "{A} هي {B}% من {R}.",
       4: "من {A} إلى {B} زيادة بنسبة {R}.", "4-": "من {A} إلى {B} نقصان بنسبة {R}.", "40": "من {A} إلى {B} لا يوجد تغيير.",
       5: "الفرق المئوي بين {A} و{B} هو {R}.", 6: "{A} و{B} على {C} تساوي {R}.",
       7: "{A} ضرب {B}% يساوي {R}.", 8: "{A} قسمة {B}% يساوي {R}.",
       9: "زيادة {A} بنسبة {B}% تعطي {R}.", 10: "إنقاص {A} بنسبة {B}% يعطي {R}."},
}
# calculation 11, "percent between two numbers" (2026-12-22): the sentence is the question of this language's guide page
# (percentage_guides_i18n.py, ex["between"]); the spoken answers are here.
SAY_BETWEEN = {
"es": "Si {A} es el 0 % y {B} es el 100 %, {C} es el {R}.",
"pt": "Se {A} é 0% e {B} é 100%, {C} é {R}.",
"id": "Jika {A} adalah 0% dan {B} adalah 100%, {C} adalah {R}.",
"fr": "Si {A} vaut 0 % et {B} vaut 100 %, {C} vaut {R}.",
"de": "Wenn {A} 0 % und {B} 100 % sind, ist {C} gleich {R}.",
"hi": "अगर {A} शून्य प्रतिशत और {B} सौ प्रतिशत है, तो {C} {R} है।",
"vi": "Nếu {A} là 0% và {B} là 100%, thì {C} là {R}.",
"tr": "{A} yüzde sıfır ve {B} yüzde yüz ise {C} değeri {R} olur.",
"ja": "{A} を0%、{B} を100%とすると、{C} は {R} です。",
"ar": "إذا كان {A} يساوي 0% و{B} يساوي 100%، فإن {C} يساوي {R}.",
}
for _c, _t in SAY_BETWEEN.items():
    SAY[_c][11] = _t


def between_eq(code):
    import percentage_guides_i18n as GI
    return GI.LANGS[code]["ex"]["between"][0].replace("{a}", "{A}").replace("{b}", "{B}").replace("{x}", "{C}")


SAY_JS = {
"es": {"Read the answer aloud": "Leer el resultado en voz alta", "times ten to the power of {n}": "por diez elevado a {n}", "Speak": "Voz", "Voice": "Voz", "Speed": "Velocidad",
       "Test": "Probar", "Close": "Cerrar", "Automatic (this device)": "Automática (este dispositivo)", "This device": "Este dispositivo", "Search voices…": "Buscar voces…",
       "Show the 🔊 buttons next to the answers": "Mostrar los botones 🔊 junto a los resultados", "Speak buttons are hidden: click to show them or choose a voice": "Los botones de voz están ocultos: pulsa para mostrarlos o elegir una voz",
       "Speak buttons: voice, speed, show or hide": "Botones de voz: voz, velocidad, mostrar u ocultar"},
"pt": {"Read the answer aloud": "Ler o resultado em voz alta", "times ten to the power of {n}": "vezes dez elevado a {n}", "Speak": "Voz", "Voice": "Voz", "Speed": "Velocidade",
       "Test": "Testar", "Close": "Fechar", "Automatic (this device)": "Automática (este aparelho)", "This device": "Este aparelho", "Search voices…": "Buscar vozes…",
       "Show the 🔊 buttons next to the answers": "Mostrar os botões 🔊 ao lado dos resultados", "Speak buttons are hidden: click to show them or choose a voice": "Os botões de voz estão ocultos: toque para mostrá-los ou escolher uma voz",
       "Speak buttons: voice, speed, show or hide": "Botões de voz: voz, velocidade, mostrar ou ocultar"},
"id": {"Read the answer aloud": "Bacakan hasilnya", "times ten to the power of {n}": "kali sepuluh pangkat {n}", "Speak": "Suara", "Voice": "Suara", "Speed": "Kecepatan",
       "Test": "Coba", "Close": "Tutup", "Automatic (this device)": "Otomatis (perangkat ini)", "This device": "Perangkat ini", "Search voices…": "Cari suara…",
       "Show the 🔊 buttons next to the answers": "Tampilkan tombol 🔊 di samping hasil", "Speak buttons are hidden: click to show them or choose a voice": "Tombol suara disembunyikan: ketuk untuk menampilkan atau memilih suara",
       "Speak buttons: voice, speed, show or hide": "Tombol suara: suara, kecepatan, tampilkan atau sembunyikan"},
"fr": {"Read the answer aloud": "Lire le résultat à voix haute", "times ten to the power of {n}": "fois dix puissance {n}", "Speak": "Voix", "Voice": "Voix", "Speed": "Vitesse",
       "Test": "Essayer", "Close": "Fermer", "Automatic (this device)": "Automatique (cet appareil)", "This device": "Cet appareil", "Search voices…": "Rechercher une voix…",
       "Show the 🔊 buttons next to the answers": "Afficher les boutons 🔊 à côté des résultats", "Speak buttons are hidden: click to show them or choose a voice": "Les boutons de lecture sont masqués : cliquez pour les afficher ou choisir une voix",
       "Speak buttons: voice, speed, show or hide": "Boutons de lecture : voix, vitesse, afficher ou masquer"},
"de": {"Read the answer aloud": "Ergebnis vorlesen", "times ten to the power of {n}": "mal zehn hoch {n}", "Speak": "Vorlesen", "Voice": "Stimme", "Speed": "Tempo",
       "Test": "Testen", "Close": "Schließen", "Automatic (this device)": "Automatisch (dieses Gerät)", "This device": "Dieses Gerät", "Search voices…": "Stimme suchen…",
       "Show the 🔊 buttons next to the answers": "🔊-Schaltflächen neben den Ergebnissen zeigen", "Speak buttons are hidden: click to show them or choose a voice": "Die Vorlese-Schaltflächen sind ausgeblendet: klicken, um sie zu zeigen oder eine Stimme zu wählen",
       "Speak buttons: voice, speed, show or hide": "Vorlese-Schaltflächen: Stimme, Tempo, zeigen oder ausblenden"},
"hi": {"Read the answer aloud": "उत्तर बोलकर सुनाएँ", "times ten to the power of {n}": "गुणा दस की घात {n}", "Speak": "आवाज़", "Voice": "आवाज़", "Speed": "गति",
       "Test": "सुनें", "Close": "बंद करें", "Automatic (this device)": "अपने-आप (यह डिवाइस)", "This device": "यह डिवाइस", "Search voices…": "आवाज़ खोजें…",
       "Show the 🔊 buttons next to the answers": "उत्तरों के पास 🔊 बटन दिखाएँ", "Speak buttons are hidden: click to show them or choose a voice": "बोलने वाले बटन छिपे हैं: उन्हें दिखाने या आवाज़ चुनने के लिए क्लिक करें",
       "Speak buttons: voice, speed, show or hide": "बोलने वाले बटन: आवाज़, गति, दिखाएँ या छिपाएँ"},
"vi": {"Read the answer aloud": "Đọc to kết quả", "times ten to the power of {n}": "nhân mười mũ {n}", "Speak": "Đọc", "Voice": "Giọng đọc", "Speed": "Tốc độ",
       "Test": "Thử", "Close": "Đóng", "Automatic (this device)": "Tự động (thiết bị này)", "This device": "Thiết bị này", "Search voices…": "Tìm giọng đọc…",
       "Show the 🔊 buttons next to the answers": "Hiện nút 🔊 cạnh các kết quả", "Speak buttons are hidden: click to show them or choose a voice": "Nút đọc đang ẩn: bấm để hiện lại hoặc chọn giọng đọc",
       "Speak buttons: voice, speed, show or hide": "Nút đọc: giọng, tốc độ, hiện hoặc ẩn"},
"tr": {"Read the answer aloud": "Sonucu sesli oku", "times ten to the power of {n}": "çarpı on üzeri {n}", "Speak": "Sesli oku", "Voice": "Ses", "Speed": "Hız",
       "Test": "Dene", "Close": "Kapat", "Automatic (this device)": "Otomatik (bu cihaz)", "This device": "Bu cihaz", "Search voices…": "Ses ara…",
       "Show the 🔊 buttons next to the answers": "Sonuçların yanında 🔊 düğmelerini göster", "Speak buttons are hidden: click to show them or choose a voice": "Sesli okuma düğmeleri gizli: göstermek ya da ses seçmek için tıklayın",
       "Speak buttons: voice, speed, show or hide": "Sesli okuma düğmeleri: ses, hız, göster veya gizle"},
"ja": {"Read the answer aloud": "答えを読み上げる", "times ten to the power of {n}": "かける10の{n}乗", "Speak": "読み上げ", "Voice": "音声", "Speed": "速さ",
       "Test": "試す", "Close": "閉じる", "Automatic (this device)": "自動（この端末）", "This device": "この端末", "Search voices…": "音声を検索…",
       "Show the 🔊 buttons next to the answers": "答えの横に 🔊 ボタンを表示", "Speak buttons are hidden: click to show them or choose a voice": "読み上げボタンは非表示です。クリックで表示するか音声を選べます",
       "Speak buttons: voice, speed, show or hide": "読み上げボタン：音声、速さ、表示・非表示"},
"ar": {"Read the answer aloud": "قراءة النتيجة بصوت عالٍ", "times ten to the power of {n}": "ضرب عشرة أس {n}", "Speak": "القراءة", "Voice": "الصوت", "Speed": "السرعة",
       "Test": "تجربة", "Close": "إغلاق", "Automatic (this device)": "تلقائي (هذا الجهاز)", "This device": "هذا الجهاز", "Search voices…": "ابحث عن صوت…",
       "Show the 🔊 buttons next to the answers": "إظهار أزرار 🔊 بجانب النتائج", "Speak buttons are hidden: click to show them or choose a voice": "أزرار القراءة مخفية: انقر لإظهارها أو لاختيار صوت",
       "Speak buttons: voice, speed, show or hide": "أزرار القراءة: الصوت، السرعة، الإظهار أو الإخفاء"},
}

EN = dict(slug="percentagecalculator", lang="en", label="English")
ORDER = ["en", "es", "pt", "id", "fr", "de", "hi", "vi", "tr", "ja", "ar"]


# Right-to-left pages (Arabic): the page content reads right to left, numbers stay left to right (typed numbers, answers, formulas).
RTL_CSS = ("<!-- PC-RTL --><style>.page-title[dir=rtl]{display:block}"
           "[dir=rtl] .eq-text input.input,[dir=rtl] .mixed-fraction-container input,[dir=rtl] .answer,[dir=rtl] .formula,[dir=rtl] .share-calc-url"
           "{direction:ltr;unicode-bidi:isolate}[dir=rtl] .pc-ask__in{text-align:right}</style><!-- /PC-RTL -->")


# Charts under each calculation (2026-12-03): toolbar button + handle tooltip + the word under the percentage-difference chart.
CHART_JS = {
"es": {"Hide charts": "Ocultar gráficos", "Show charts": "Mostrar gráficos", "Show or hide a chart under each calculation": "Mostrar u ocultar un gráfico bajo cada cálculo", "Drag to change": "Arrastra para cambiar", "average": "promedio"},
"pt": {"Hide charts": "Ocultar gráficos", "Show charts": "Mostrar gráficos", "Show or hide a chart under each calculation": "Mostrar ou ocultar um gráfico sob cada cálculo", "Drag to change": "Arraste para mudar", "average": "média"},
"id": {"Hide charts": "Sembunyikan grafik", "Show charts": "Tampilkan grafik", "Show or hide a chart under each calculation": "Tampilkan atau sembunyikan grafik di bawah setiap perhitungan", "Drag to change": "Seret untuk mengubah", "average": "rata-rata"},
"fr": {"Hide charts": "Masquer les graphiques", "Show charts": "Afficher les graphiques", "Show or hide a chart under each calculation": "Afficher ou masquer un graphique sous chaque calcul", "Drag to change": "Faites glisser pour modifier", "average": "moyenne"},
"de": {"Hide charts": "Diagramme ausblenden", "Show charts": "Diagramme einblenden", "Show or hide a chart under each calculation": "Ein Diagramm unter jeder Rechnung ein- oder ausblenden", "Drag to change": "Zum Ändern ziehen", "average": "Mittelwert"},
"hi": {"Hide charts": "चार्ट छिपाएँ", "Show charts": "चार्ट दिखाएँ", "Show or hide a chart under each calculation": "हर गणना के नीचे चार्ट दिखाएँ या छिपाएँ", "Drag to change": "बदलने के लिए खींचें", "average": "औसत"},
"vi": {"Hide charts": "Ẩn biểu đồ", "Show charts": "Hiện biểu đồ", "Show or hide a chart under each calculation": "Hiện hoặc ẩn biểu đồ dưới mỗi phép tính", "Drag to change": "Kéo để thay đổi", "average": "trung bình"},
"tr": {"Hide charts": "Grafikleri gizle", "Show charts": "Grafikleri göster", "Show or hide a chart under each calculation": "Her hesaplamanın altındaki grafiği göster veya gizle", "Drag to change": "Değiştirmek için sürükleyin", "average": "ortalama"},
"ja": {"Hide charts": "グラフを隠す", "Show charts": "グラフを表示", "Show or hide a chart under each calculation": "各計算の下のグラフを表示・非表示", "Drag to change": "ドラッグして変更", "average": "平均"},
"ar": {"Hide charts": "إخفاء الرسوم البيانية", "Show charts": "إظهار الرسوم البيانية", "Show or hide a chart under each calculation": "إظهار أو إخفاء رسم بياني تحت كل حساب", "Drag to change": "اسحب للتغيير", "average": "المتوسط"},
}

# 2026-12-04 (js/pc-kit.js + the View / Fill window controls in js/percentagecalculator.js): number-box buttons, columns, Fill window,
# and the guide pages' chart toggle (build_percentage_guides.py adds these to PCG_I18N too).
from percentage_mine_i18n import MINE_JS  # Tips, toolbar More button, "Make my own calculation" (2026-12-05)
KIT_KEYS = ["Work it out", "Add 1", "Add 1 (hold to keep going)", "Take away 1", "Take away 1 (hold to keep going)", "Columns", "Auto",
            "Calculations in columns, and the up / down buttons in the boxes",
            "Auto puts calculations side by side when the page is wide: choose Wide or Theatre at the top of the page, or Fill window.",
            "Up / down buttons in the number boxes", "Fill window", "Exit window", "Back to the page (Esc)",
            "Make the calculator fill the whole browser window", "Hide chart", "Show chart", "Drag to change", "average", "Close"]
_KIT = {
"es": ["Calcular", "Sumar 1", "Sumar 1 (mantén pulsado para seguir)", "Restar 1", "Restar 1 (mantén pulsado para seguir)", "Columnas", "Auto",
       "Cálculos en columnas y los botones arriba / abajo en las casillas",
       "Auto pone los cálculos uno al lado del otro cuando la página es ancha: elige Wide o Theatre arriba de la página, o Llenar ventana.",
       "Botones arriba / abajo en las casillas", "Llenar ventana", "Salir de la ventana", "Volver a la página (Esc)",
       "Haz que la calculadora llene toda la ventana del navegador", "Ocultar gráfico", "Mostrar gráfico", "Arrastra para cambiar", "promedio", "Cerrar"],
"pt": ["Calcular", "Somar 1", "Somar 1 (segure para continuar)", "Subtrair 1", "Subtrair 1 (segure para continuar)", "Colunas", "Auto",
       "Cálculos em colunas e os botões para cima / para baixo nas caixas",
       "Auto coloca os cálculos lado a lado quando a página é larga: escolha Wide ou Theatre no topo da página, ou Preencher janela.",
       "Botões para cima / para baixo nas caixas", "Preencher janela", "Sair da janela", "Voltar à página (Esc)",
       "Faça a calculadora ocupar toda a janela do navegador", "Ocultar gráfico", "Mostrar gráfico", "Arraste para mudar", "média", "Fechar"],
"id": ["Hitung", "Tambah 1", "Tambah 1 (tahan untuk terus)", "Kurangi 1", "Kurangi 1 (tahan untuk terus)", "Kolom", "Otomatis",
       "Perhitungan dalam kolom, dan tombol naik / turun di dalam kotak",
       "Otomatis menaruh perhitungan berdampingan saat halaman lebar: pilih Wide atau Theatre di atas halaman, atau Isi jendela.",
       "Tombol naik / turun di kotak angka", "Isi jendela", "Keluar dari jendela", "Kembali ke halaman (Esc)",
       "Buat kalkulator memenuhi seluruh jendela browser", "Sembunyikan grafik", "Tampilkan grafik", "Seret untuk mengubah", "rata-rata", "Tutup"],
"fr": ["Calculer", "Ajouter 1", "Ajouter 1 (maintenez pour continuer)", "Retirer 1", "Retirer 1 (maintenez pour continuer)", "Colonnes", "Auto",
       "Calculs en colonnes et boutons haut / bas dans les cases",
       "Auto place les calculs côte à côte quand la page est large : choisissez Wide ou Theatre en haut de la page, ou Plein écran fenêtre.",
       "Boutons haut / bas dans les cases", "Plein écran fenêtre", "Quitter la fenêtre", "Revenir à la page (Échap)",
       "La calculatrice remplit toute la fenêtre du navigateur", "Masquer le graphique", "Afficher le graphique", "Faites glisser pour modifier", "moyenne", "Fermer"],
"de": ["Ausrechnen", "1 dazu", "1 dazu (gedrückt halten für mehr)", "1 weniger", "1 weniger (gedrückt halten für mehr)", "Spalten", "Auto",
       "Rechnungen in Spalten und die Auf- / Ab-Tasten in den Feldern",
       "Auto stellt die Rechnungen nebeneinander, wenn die Seite breit ist: oben auf der Seite Wide oder Theatre wählen, oder Fenster füllen.",
       "Auf- / Ab-Tasten in den Zahlenfeldern", "Fenster füllen", "Fenster verlassen", "Zurück zur Seite (Esc)",
       "Der Rechner füllt das ganze Browserfenster", "Diagramm ausblenden", "Diagramm einblenden", "Zum Ändern ziehen", "Mittelwert", "Schließen"],
"hi": ["हल करें", "1 जोड़ें", "1 जोड़ें (लगातार के लिए दबाए रखें)", "1 घटाएँ", "1 घटाएँ (लगातार के लिए दबाए रखें)", "कॉलम", "अपने आप",
       "गणनाएँ कॉलम में, और बॉक्स में ऊपर / नीचे बटन",
       "पेज चौड़ा होने पर 'अपने आप' गणनाओं को साथ-साथ रखता है: पेज के ऊपर Wide या Theatre चुनें, या पूरी विंडो।",
       "संख्या बॉक्स में ऊपर / नीचे बटन", "पूरी विंडो", "विंडो से बाहर", "पेज पर वापस (Esc)",
       "कैलकुलेटर को पूरी ब्राउज़र विंडो में दिखाएँ", "चार्ट छिपाएँ", "चार्ट दिखाएँ", "बदलने के लिए खींचें", "औसत", "बंद करें"],
"vi": ["Tính", "Cộng 1", "Cộng 1 (giữ để tiếp tục)", "Trừ 1", "Trừ 1 (giữ để tiếp tục)", "Cột", "Tự động",
       "Các phép tính theo cột, và nút lên / xuống trong ô",
       "Tự động đặt các phép tính cạnh nhau khi trang rộng: chọn Wide hoặc Theatre ở đầu trang, hoặc Toàn cửa sổ.",
       "Nút lên / xuống trong ô số", "Toàn cửa sổ", "Thoát cửa sổ", "Quay lại trang (Esc)",
       "Cho máy tính chiếm toàn bộ cửa sổ trình duyệt", "Ẩn biểu đồ", "Hiện biểu đồ", "Kéo để thay đổi", "trung bình", "Đóng"],
"tr": ["Hesapla", "1 ekle", "1 ekle (devam etmek için basılı tutun)", "1 çıkar", "1 çıkar (devam etmek için basılı tutun)", "Sütunlar", "Otomatik",
       "Hesaplamalar sütunlarda ve kutulardaki yukarı / aşağı düğmeleri",
       "Otomatik, sayfa genişken hesaplamaları yan yana koyar: sayfanın üstünden Wide veya Theatre'ı ya da Pencereyi doldur'u seçin.",
       "Sayı kutularında yukarı / aşağı düğmeleri", "Pencereyi doldur", "Pencereden çık", "Sayfaya dön (Esc)",
       "Hesap makinesi tüm tarayıcı penceresini kaplasın", "Grafiği gizle", "Grafiği göster", "Değiştirmek için sürükleyin", "ortalama", "Kapat"],
"ja": ["計算する", "1増やす", "1増やす（押し続けると連続）", "1減らす", "1減らす（押し続けると連続）", "列", "自動",
       "計算を列に並べる、入力欄の上下ボタン",
       "自動：ページが広いときは計算を横に並べます。ページ上部で Wide か Theatre、またはウィンドウ全体を選んでください。",
       "入力欄の上下ボタン", "ウィンドウ全体", "ウィンドウ表示を終了", "ページに戻る（Esc）",
       "計算機をブラウザのウィンドウ全体に表示", "グラフを隠す", "グラフを表示", "ドラッグして変更", "平均", "閉じる"],
"ar": ["احسب", "أضف 1", "أضف 1 (اضغط مطولًا للاستمرار)", "اطرح 1", "اطرح 1 (اضغط مطولًا للاستمرار)", "الأعمدة", "تلقائي",
       "الحسابات في أعمدة، وأزرار الأعلى / الأسفل في الخانات",
       "التلقائي يضع الحسابات جنبًا إلى جنب عندما تكون الصفحة عريضة: اختر Wide أو Theatre أعلى الصفحة، أو ملء النافذة.",
       "أزرار الأعلى / الأسفل في خانات الأرقام", "ملء النافذة", "الخروج من النافذة", "العودة إلى الصفحة (Esc)",
       "اجعل الآلة الحاسبة تملأ نافذة المتصفح كلها", "إخفاء الرسم", "إظهار الرسم", "اسحب للتغيير", "المتوسط", "إغلاق"],
}
KIT_JS = {code: dict(zip(KIT_KEYS, vals)) for code, vals in _KIT.items()}
assert all(len(v) == len(KIT_KEYS) for v in _KIT.values())

# 2026-12-04: per-calculation width + big view (js/percentagecalculator.js)
BIG_KEYS = ["Width: the whole row (click for normal)", "Width: 2 columns (click for the whole row)", "Width: normal (click for 2 columns)",
            "Width of this calculation", "Show this calculation big", "Previous", "Next", "Close big view", "Calculations", "Big view"]
_BIG = {
"es": ["Ancho: toda la fila (clic para normal)", "Ancho: 2 columnas (clic para toda la fila)", "Ancho: normal (clic para 2 columnas)", "Ancho de este cálculo", "Ver este cálculo en grande", "Anterior", "Siguiente", "Cerrar vista grande", "Cálculos", "Vista grande"],
"pt": ["Largura: a linha toda (clique para normal)", "Largura: 2 colunas (clique para a linha toda)", "Largura: normal (clique para 2 colunas)", "Largura deste cálculo", "Ver este cálculo em tamanho grande", "Anterior", "Próximo", "Fechar visão grande", "Cálculos", "Visão grande"],
"id": ["Lebar: satu baris penuh (klik untuk normal)", "Lebar: 2 kolom (klik untuk satu baris)", "Lebar: normal (klik untuk 2 kolom)", "Lebar perhitungan ini", "Tampilkan perhitungan ini besar", "Sebelumnya", "Berikutnya", "Tutup tampilan besar", "Perhitungan", "Tampilan besar"],
"fr": ["Largeur : toute la ligne (clic pour normal)", "Largeur : 2 colonnes (clic pour toute la ligne)", "Largeur : normale (clic pour 2 colonnes)", "Largeur de ce calcul", "Afficher ce calcul en grand", "Précédent", "Suivant", "Fermer la vue en grand", "Calculs", "Vue en grand"],
"de": ["Breite: ganze Zeile (Klick für normal)", "Breite: 2 Spalten (Klick für ganze Zeile)", "Breite: normal (Klick für 2 Spalten)", "Breite dieser Rechnung", "Diese Rechnung groß zeigen", "Zurück", "Weiter", "Große Ansicht schließen", "Rechnungen", "Große Ansicht"],
"hi": ["चौड़ाई: पूरी पंक्ति (सामान्य के लिए क्लिक करें)", "चौड़ाई: 2 कॉलम (पूरी पंक्ति के लिए क्लिक करें)", "चौड़ाई: सामान्य (2 कॉलम के लिए क्लिक करें)", "इस गणना की चौड़ाई", "इस गणना को बड़ा दिखाएँ", "पिछला", "अगला", "बड़ा दृश्य बंद करें", "गणनाएँ", "बड़ा दृश्य"],
"vi": ["Độ rộng: cả hàng (bấm để về bình thường)", "Độ rộng: 2 cột (bấm để cả hàng)", "Độ rộng: bình thường (bấm để 2 cột)", "Độ rộng của phép tính này", "Xem phép tính này cỡ lớn", "Trước", "Tiếp", "Đóng chế độ xem lớn", "Các phép tính", "Xem lớn"],
"tr": ["Genişlik: tüm satır (normal için tıklayın)", "Genişlik: 2 sütun (tüm satır için tıklayın)", "Genişlik: normal (2 sütun için tıklayın)", "Bu hesaplamanın genişliği", "Bu hesaplamayı büyük göster", "Önceki", "Sonraki", "Büyük görünümü kapat", "Hesaplamalar", "Büyük görünüm"],
"ja": ["幅：行全体（クリックで標準）", "幅：2列分（クリックで行全体）", "幅：標準（クリックで2列分）", "この計算の幅", "この計算を大きく表示", "前へ", "次へ", "大きな表示を閉じる", "計算", "大きな表示"],
"ar": ["العرض: الصف كله (انقر للعادي)", "العرض: عمودان (انقر للصف كله)", "العرض: عادي (انقر لعمودين)", "عرض هذا الحساب", "اعرض هذا الحساب بحجم كبير", "السابق", "التالي", "إغلاق العرض الكبير", "الحسابات", "عرض كبير"],
}
BIG_JS = {code: dict(zip(BIG_KEYS, vals)) for code, vals in _BIG.items()}
assert all(len(v) == len(BIG_KEYS) for v in _BIG.values())

# "How?" on the formula buttons and the word-problem line under the calculations (2026-12-12, /edits 4e8c57bbc321)
_HOW = {
"es": ["¿Cómo?", "Mostrar cómo se calcula", "¿Atascado con un problema escrito? Escríbelo con palabras arriba o mira las <a class=\"link\" href=\"#pc-guides\">guías paso a paso</a>."],
"pt": ["Como?", "Mostrar como é calculado", "Travado num problema escrito? Escreva-o em palavras acima ou veja os <a class=\"link\" href=\"#pc-guides\">guias passo a passo</a>."],
"id": ["Caranya?", "Tunjukkan cara menghitungnya", "Bingung dengan soal cerita? Ketik dengan kata-kata di atas, atau lihat <a class=\"link\" href=\"#pc-guides\">panduan langkah demi langkah</a>."],
"fr": ["Comment ?", "Montrer comment c’est calculé", "Bloqué sur un problème ? Écrivez-le en mots plus haut ou consultez les <a class=\"link\" href=\"#pc-guides\">guides pas à pas</a>."],
"de": ["Wie?", "Zeigen, wie es gerechnet wird", "Hängen Sie an einer Textaufgabe? Schreiben Sie sie oben in Worten oder lesen Sie die <a class=\"link\" href=\"#pc-guides\">Schritt-für-Schritt-Anleitungen</a>."],
"hi": ["कैसे?", "दिखाएँ कि जवाब कैसे निकला", "शब्दों वाले सवाल में अटके हैं? ऊपर उसे शब्दों में लिखें या <a class=\"link\" href=\"#pc-guides\">चरण-दर-चरण गाइड</a> देखें।"],
"vi": ["Cách tính?", "Xem cách tính ra kết quả", "Vướng một bài toán có lời văn? Gõ nó bằng lời ở trên hoặc xem <a class=\"link\" href=\"#pc-guides\">hướng dẫn từng bước</a>."],
"tr": ["Nasıl?", "Nasıl hesaplandığını göster", "Bir problemde mi takıldınız? Yukarıda kelimelerle yazın ya da <a class=\"link\" href=\"#pc-guides\">adım adım rehberlere</a> bakın."],
"ja": ["求め方", "答えの求め方を表示", "文章題でお困りですか？上の欄に言葉で入力するか、<a class=\"link\" href=\"#pc-guides\">ステップごとのガイド</a>をご覧ください。"],
"ar": ["كيف؟", "اعرض طريقة الحساب", "هل علقت في مسألة كلامية؟ اكتبها بالكلمات في الأعلى أو اطلع على <a class=\"link\" href=\"#pc-guides\">الأدلة خطوة بخطوة</a>."],
}
HOW_JS = {code: {"How?": v[0], "Show how the answer is worked out": v[1]} for code, v in _HOW.items()}

# the bar of buttons on every calculation: drag, fold, hide (2026-12-29, /edits e8298bea6c4a)
LAY_KEYS = ["Buttons for: {n}", "Move up", "Move down", "Hide this calculation", "Move, fold, hide…", "Hidden calculations:", "Show this calculation again", "Show all",
            "Hidden. Click here to bring it back.", "Put every calculation back in its first place and size",
            "Every calculation has its own buttons: point at it (on a phone tap its <b>⋯</b>) to drag it to another place, make it wide or big, fold it or hide it."]
_LAY = {
"es": ["Botones de: {n}", "Subir", "Bajar", "Ocultar este cálculo", "Mover, plegar, ocultar…", "Cálculos ocultos:", "Mostrar este cálculo otra vez", "Mostrar todos", "Oculto. Haz clic aquí para recuperarlo.", "Devolver cada cálculo a su lugar y tamaño originales", "Cada cálculo tiene sus propios botones: pasa el ratón por encima (en el móvil toca <b>⋯</b>) para arrastrarlo a otro lugar, hacerlo ancho o grande, plegarlo u ocultarlo."],
"pt": ["Botões de: {n}", "Mover para cima", "Mover para baixo", "Ocultar este cálculo", "Mover, recolher, ocultar…", "Cálculos ocultos:", "Mostrar este cálculo de novo", "Mostrar todos", "Oculto. Clique aqui para trazê-lo de volta.", "Colocar cada cálculo de volta no lugar e tamanho originais", "Cada cálculo tem seus próprios botões: passe o mouse sobre ele (no celular toque em <b>⋯</b>) para arrastá-lo, deixá-lo largo ou grande, recolhê-lo ou ocultá-lo."],
"id": ["Tombol untuk: {n}", "Pindah ke atas", "Pindah ke bawah", "Sembunyikan perhitungan ini", "Pindah, lipat, sembunyikan…", "Perhitungan tersembunyi:", "Tampilkan lagi perhitungan ini", "Tampilkan semua", "Disembunyikan. Klik di sini untuk menampilkannya lagi.", "Kembalikan semua perhitungan ke tempat dan ukuran semula", "Setiap perhitungan punya tombolnya sendiri: arahkan mouse ke sana (di ponsel ketuk <b>⋯</b>) untuk menyeret, melebarkan, memperbesar, melipat, atau menyembunyikannya."],
"fr": ["Boutons de : {n}", "Monter", "Descendre", "Masquer ce calcul", "Déplacer, replier, masquer…", "Calculs masqués :", "Afficher de nouveau ce calcul", "Tout afficher", "Masqué. Cliquez ici pour le faire revenir.", "Remettre chaque calcul à sa place et à sa taille d’origine", "Chaque calcul a ses propres boutons : passez la souris dessus (sur téléphone, touchez <b>⋯</b>) pour le déplacer, l’élargir, l’agrandir, le replier ou le masquer."],
"de": ["Knöpfe für: {n}", "Nach oben", "Nach unten", "Diese Rechnung ausblenden", "Verschieben, einklappen, ausblenden…", "Ausgeblendete Rechnungen:", "Diese Rechnung wieder zeigen", "Alle zeigen", "Ausgeblendet. Hier klicken, um sie zurückzuholen.", "Alle Rechnungen an ihren alten Platz und in ihre alte Größe zurücksetzen", "Jede Rechnung hat ihre eigenen Knöpfe: mit der Maus darauf zeigen (am Handy auf <b>⋯</b> tippen), um sie zu verschieben, breit oder groß zu machen, einzuklappen oder auszublenden."],
"hi": ["इसके बटन: {n}", "ऊपर ले जाएँ", "नीचे ले जाएँ", "यह गणना छिपाएँ", "खिसकाएँ, समेटें, छिपाएँ…", "छिपी हुई गणनाएँ:", "यह गणना फिर दिखाएँ", "सब दिखाएँ", "छिपा दी गई। वापस लाने के लिए यहाँ क्लिक करें।", "हर गणना को उसकी पहली जगह और आकार पर लौटाएँ", "हर गणना के अपने बटन हैं: उस पर माउस ले जाएँ (फ़ोन पर <b>⋯</b> दबाएँ) और उसे खिसकाएँ, चौड़ा या बड़ा करें, समेटें या छिपाएँ।"],
"vi": ["Các nút của: {n}", "Chuyển lên", "Chuyển xuống", "Ẩn phép tính này", "Di chuyển, thu gọn, ẩn…", "Phép tính đang ẩn:", "Hiện lại phép tính này", "Hiện tất cả", "Đã ẩn. Bấm vào đây để hiện lại.", "Đưa mọi phép tính về vị trí và kích thước ban đầu", "Mỗi phép tính có các nút riêng: rê chuột lên nó (trên điện thoại chạm <b>⋯</b>) để kéo sang chỗ khác, mở rộng, phóng to, thu gọn hoặc ẩn đi."],
"tr": ["Şunun düğmeleri: {n}", "Yukarı taşı", "Aşağı taşı", "Bu hesabı gizle", "Taşı, daralt, gizle…", "Gizli hesaplar:", "Bu hesabı yeniden göster", "Tümünü göster", "Gizlendi. Geri getirmek için buraya tıklayın.", "Her hesabı ilk yerine ve boyutuna döndür", "Her hesabın kendi düğmeleri var: üzerine gelin (telefonda <b>⋯</b> simgesine dokunun) ve taşıyın, genişletin, büyütün, daraltın ya da gizleyin."],
"ja": ["ボタン: {n}", "上へ移動", "下へ移動", "この計算を隠す", "移動・折りたたみ・非表示…", "隠した計算:", "この計算をもう一度表示", "すべて表示", "隠しました。ここをクリックすると元に戻ります。", "すべての計算を最初の位置と大きさに戻す", "計算ごとにボタンがあります。マウスを重ねる（スマホでは<b>⋯</b>をタップする）と、移動、幅の変更、拡大、折りたたみ、非表示ができます。"],
"ar": ["أزرار: {n}", "نقل إلى أعلى", "نقل إلى أسفل", "إخفاء هذا الحساب", "نقل، طي، إخفاء…", "الحسابات المخفية:", "إظهار هذا الحساب مجددًا", "إظهار الكل", "تم الإخفاء. انقر هنا لإعادته.", "إعادة كل حساب إلى مكانه وحجمه الأصليين", "لكل حساب أزراره الخاصة: مرّر الفأرة فوقه (وعلى الهاتف المس <b>⋯</b>) لسحبه إلى مكان آخر أو توسيعه أو تكبيره أو طيّه أو إخفائه."],
}
LAY_JS = {code: dict(zip(LAY_KEYS, vals)) for code, vals in _LAY.items()}
assert all(len(v) == len(LAY_KEYS) for v in _LAY.values())

def esc(s):
    return s.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")


def head_links(code):
    """hreflang links for every language + the language switcher; identical on all six pages except the current marker."""
    links = ['<link rel="alternate" hreflang="%s" href="https://mes.fm/%s" />' % ((L["lang"] if c != "en" else "en"), L["slug"])
             for c, L in [(c, EN if c == "en" else LANGS[c]) for c in ORDER]]
    links.append('<link rel="alternate" hreflang="x-default" href="https://mes.fm/percentagecalculator" />')
    return "<!-- PC-HREFLANG -->" + "".join(links) + "<!-- /PC-HREFLANG -->"


# The language menu: the same <details> button as the BMI pages (.bm-lang in tool_apps_src/bmicalculator/app.css), right-aligned
# "🌐 English ▾" opening a list of the native names, the current one bold + aria-current. Real <a href> links, so crawlers still
# follow them. These are classic-shell pages without the tool CSS, so the styles travel inside the marker block; the dark rules
# carry an extra "html" so they beat display-controls.js's derived dark twins. Percentage blue instead of the BMI pink.
LANG_WORD = {"en": "Language", "es": "Idioma", "pt": "Idioma", "id": "Bahasa", "fr": "Langue", "de": "Sprache",
             "hi": "भाषा", "vi": "Ngôn ngữ", "tr": "Dil", "ja": "言語", "ar": "اللغة"}
LANG_CSS = (
    "<style>"
    ".pc-lang{display:flex;justify-content:flex-end;margin:0.6em 0 0;}"
    ".pc-lang details{position:relative;font-size:1.05em;}"
    ".pc-lang summary{cursor:pointer;list-style:none;padding:0.35em 0.8em;min-height:2.2em;box-sizing:border-box;display:flex;align-items:center;"
    "border:1px solid #b9cbe0;border-radius:999px;background:#fff;color:#1d5a91;font-weight:600;user-select:none;}"
    ".pc-lang summary::-webkit-details-marker{display:none;}"
    ".pc-lang summary::after{content:\" \\25BE\";white-space:pre;}"
    ".pc-lang summary:focus-visible{outline:2px solid #1d5a91;outline-offset:2px;}"
    ".pc-lang ul{position:absolute;right:0;top:calc(100% + 4px);z-index:30;margin:0;padding:0.35em 0;list-style:none;min-width:12em;"
    "background:#fff;border:1px solid #b9cbe0;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,0.14);}"
    ".pc-lang li{margin:0;padding:0;list-style:none;}"
    ".pc-lang li a{display:block;padding:0.5em 1em;color:#333 !important;text-decoration:none !important;}"
    ".pc-lang li a:hover,.pc-lang li a:focus{background:#e6f0fa;}"
    ".pc-lang li a[aria-current]{font-weight:700;color:#1d5a91 !important;}"
    "html body.dark-mode .pc-lang summary,html body.dark-mode .pc-lang ul{background:#262626;border-color:#4a5868;color:#9fcbf2;}"
    "html body.dark-mode .pc-lang li a{color:#e6e6e6 !important;}"
    "html body.dark-mode .pc-lang li a:hover,html body.dark-mode .pc-lang li a:focus{background:#2f3b48;}"
    "html body.dark-mode .pc-lang li a[aria-current]{color:#9fcbf2 !important;}"
    "</style>"
)


def switcher(code):
    cur = EN if code == "en" else LANGS[code]
    items = []
    for c in ORDER:
        L = EN if c == "en" else LANGS[c]
        items.append('<li><a href="/%s" hreflang="%s" lang="%s"%s>%s</a></li>'
                     % (L["slug"], L["lang"], L["lang"], ' aria-current="page"' if c == code else "", L["label"]))
    return ('<!-- PC-LANGS -->' + LANG_CSS + '<nav class="pc-lang" aria-label="%s"><details><summary>&#127760; %s</summary><ul>%s</ul></details></nav>'
            % (LANG_WORD[code], cur["label"], "".join(items)) + '<!-- /PC-LANGS -->')


def put_shared(html, code):
    """hreflang in <head> + switcher after the intro paragraph; replaces earlier copies (idempotent)."""
    html = re.sub(r"<!-- PC-HREFLANG -->.*?<!-- /PC-HREFLANG -->", "", html, flags=re.S)
    html = re.sub(r"<!-- PC-LANGS -->.*?<!-- /PC-LANGS -->", "", html, flags=re.S)
    html = html.replace("</title>", "</title>" + head_links(code), 1)
    i = html.index('<p class="page-description"')
    j = html.index("</p>", i) + len("</p>")
    return html[:j] + switcher(code) + html[j:]


def sentence(tpl, inputs):
    """'¿{A} es qué porcentaje de {B}?' + the two original <input> tags -> spans and inputs in A, B order.
    Languages that say B first ("{B} का {A}% कितना है?", "{B} の {A}% はいくつ？") keep the inputs in A, B order in the HTML (the
    script, share links and saved rows read them by position) and show them in the sentence's order with CSS flex `order`;
    such a row's .eq-text gets data-ord and the flex style (js/percentagecalculator.js reads data-ord for the collapsed label)."""
    def span(s):
        return "<span>%s</span>" % s.replace(" ", "&nbsp;")
    if "{C}" in tpl:                                   # calculation 11: three boxes, always A, B, C in reading order; spaces may wrap (long sentence)
        assert tpl.index("{A}") < tpl.index("{B}") < tpl.index("{C}"), tpl
        parts = re.split(r"\{[ABC]\}", tpl)
        sp = lambda t: "<span>%s</span>" % re.sub(r"^ | $", "&nbsp;", t) if t else ""
        return sp(parts[0]) + "".join(inp + sp(t) for inp, t in zip(inputs, parts[1:])), False
    if tpl.index("{A}") < tpl.index("{B}"):
        out, rest = [], tpl
        for key, inp in zip(("{A}", "{B}"), inputs):
            before, rest = rest.split(key, 1)
            if before:
                out.append(span(before))
            out.append(inp)
        if rest:
            out.append(span(rest))
        return "".join(out), False
    # B first: pieces in reading order, then written with A's input before B's
    pre, rest = tpl.split("{B}", 1)
    mid, post = rest.split("{A}", 1)
    pieces = [(pre, None), ("", inputs[1]), (mid, None), ("", inputs[0]), (post, None)]
    items = []
    for k, (txt, inp) in enumerate(pieces, 1):
        if inp is not None:
            items.append((k, inp.replace("<input ", '<input style="order:%d" ' % k, 1)))
        elif txt:
            items.append((k, '<span style="order:%d">%s</span>' % (k, txt.replace(" ", "&nbsp;"))))
    a = [x for x in items if x[0] == 4][0]; b = [x for x in items if x[0] == 2][0]
    rest = [x for x in items if x[0] not in (2, 4)]
    html = "".join(x[1] for x in rest[:1]) + a[1] + "".join(x[1] for x in rest[1:]) + b[1]
    return html, True


def ask_html(code):
    A = ASK[code]
    return ('<!-- PC-ASK: type a question in words, it fills the matching calculation (main_js/mes-ask.js, MESAsk.percent(text, "%s"); hidden where that script is missing) -->\n'
            '\t\t<div class="pc-ask" id="pc-ask" hidden>\n'
            '\t\t\t<label for="pc-ask-in" class="pc-ask__l">%s</label>\n'
            '\t\t\t<div class="pc-ask__row"><input id="pc-ask-in" class="pc-ask__in" type="text" autocomplete="off" spellcheck="false" placeholder="%s" aria-describedby="pc-ask-out"><button type="button" class="pc-ask__go" id="pc-ask-go">%s</button></div>\n'
            '\t\t\t<div class="pc-ask__out" id="pc-ask-out" aria-live="polite"></div>\n'
            '\t\t</div>\n'
            '\t\t<!-- /PC-ASK -->') % (code, esc(A["label"]), esc(A["placeholder"]), esc(A["button"]))


def ask_js(code):
    """The English page's PC-ASK-JS block, with this language's words (and its decimal mark) passed in as data."""
    A, L = ASK[code], LANGS[code]
    names = {n: re.sub(r"^[¿]|\s*[?？؟]$", "", t.replace("{A}", "A").replace("{B}", "B")) for n, t in list(L["eq"].items()) + [(11, between_eq(code).replace("{C}", "C"))] if n != 6}
    if L.get("rtl"):                                   # "A%" inside an Arabic sentence: keep it A% (not %A)
        import percentage_guides_i18n as GI
        names = {n: GI.iso(v) for n, v in names.items()}
    cfg = dict(lang=code, dec=L["dec"], names=names, unsure=esc(A["unsure"]) + " " + ", ".join("<b>%s</b>" % esc(e) for e in A["examples"]) + L.get("end", "."),
               filled=A["filled"], answer=A["answer"])
    if L.get("end"):
        cfg["end"] = L["end"]
    return ('<!-- PC-ASK-JS --><script src="/main_js/mes-ask.js?v=1" defer></script><script>\n'
            '(function () {\n'
            '\tvar C = %s;\n'
            '\tfunction go() {\n'
            "\t\tvar box = document.getElementById('pc-ask'); if (!box || !window.MESAsk) return; box.hidden = false;\n"
            "\t\tvar inp = document.getElementById('pc-ask-in'), out = document.getElementById('pc-ask-out');\n"
            "\t\tif (MESAsk.mic) MESAsk.mic(inp, {after: inp, onFinal: fill});\n"
            "\t\tfunction num(v) { return String(v).replace('.', C.dec); }\n"
            "\t\tfunction esc(s) { return String(s).replace(/[&<>]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]; }); }\n"
            '\t\tfunction fill() {\n'
            "\t\t\tvar t = inp.value.trim(); if (!t) { out.textContent = ''; return; }\n"
            '\t\t\tvar r = MESAsk.percent(t, C.lang);\n'
            '\t\t\tif (!r) { out.innerHTML = C.unsure; return; }\n'
            "\t\t\tvar eq = document.getElementById('equation-' + r.eq); if (!eq) return;\n"
            "\t\t\tvar ins = eq.querySelectorAll('.eq-text input.input'); if (ins.length < 2) return;\n"
            "\t\t\t(r.c == null ? [r.a, r.b] : [r.a, r.b, r.c]).forEach(function (v, i) { ins[i].value = num(v); ins[i].dispatchEvent(new Event('input', {bubbles: true})); ins[i].dispatchEvent(new Event('keyup', {bubbles: true})); ins[i].dispatchEvent(new Event('change', {bubbles: true})); });\n"
            "\t\t\tif (window.PCLayout) { PCLayout.reveal(eq); PCLayout.flash(eq); }\n"
            "\t\t\tsetTimeout(function () { var a = eq.querySelector('.answer'), ans = a ? a.textContent.trim() : '';\n"
            "\t\t\t\tout.innerHTML = C.filled.replace('{name}', esc(C.names[r.eq])).replace('{a}', num(r.a)).replace('{b}', num(r.b) + (r.c == null ? '' : ', ' + num(r.c))) + (ans ? C.answer.replace('{ans}', esc(ans)) : '') + (C.end || '.'); }, 120);\n"
            '\t\t}\n'
            "\t\tdocument.getElementById('pc-ask-go').addEventListener('click', fill);\n"
            "\t\tinp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); fill(); } });\n"
            '\t}\n'
            "\tif (document.readyState === 'complete') go(); else window.addEventListener('load', go);\n"
            '})();\n'
            '</script><!-- /PC-ASK-JS -->') % json.dumps(cfg, ensure_ascii=False)


def translate(src, code):
    L = LANGS[code]
    h = src
    def rep(old, new, count=1):
        nonlocal h
        n = h.count(old)
        assert (n >= 1) if count == -1 else (n == count), (code, n, old[:70])
        h = h.replace(old, new)
    url = "https://mes.fm/" + L["slug"]
    title_doc = L["doc_title"]
    rep('<html lang="en">', '<html lang="%s">' % L["lang"])
    rep("<title>Percentage Calculator: % Of, Increase, Change &amp; Difference</title>", "<title>%s</title>" % esc(title_doc))
    rep('<link rel="canonical" href="https://mes.fm/percentagecalculator" />', '<link rel="canonical" href="%s" />' % url)
    rep('<meta property="og:url" content="https://mes.fm/percentagecalculator" />',
        '<meta property="og:url" content="%s" />        <meta property="og:locale" content="%s" />' % (url, L["locale"]))
    rep('<meta property="og:title" content="Percentage Calculator: % Of, Increase, Change &amp; Difference" />', '<meta property="og:title" content="%s" />' % esc(title_doc))
    en_desc = "Free percentage calculator: what is X% of Y, X is what % of Y, percent increase or decrease, percent difference and reverse %. Answers as you type."
    rep(en_desc, esc(L["desc"]), -1)
    rep('<meta name="twitter:title" content="Percentage Calculator">', '<meta name="twitter:title" content="%s">' % esc(L["title"]))
    rep('<meta name="twitter:image:alt" content="Percentage Calculator">', '<meta name="twitter:image:alt" content="%s">' % esc(L["title"]))
    rep('"name": "Percentage Calculator", "url": "https://mes.fm/percentagecalculator"',
        '"name": %s, "url": "%s", "inLanguage": "%s"' % (json.dumps(L["title"], ensure_ascii=False), url, L["lang"]))
    # header + intro
    rep('<p class="calculator-title">MES Percentage Calculator</p>', '<p class="calculator-title">%s</p>' % L["brand"])
    rep('<p class="tag-line">Calculate Percent Increase or Decrease, Ratios, Fractions, and More</p>', '<p class="tag-line">%s</p>' % L["tag"])
    rep('<h1 class="page-title">Percentage Calculator</h1>', '<h1 class="page-title">%s</h1>' % L["title"])
    i = h.index('<p class="page-description">'); j = h.index("</p>", i) + 4
    h = h[:i] + '<p class="page-description">%s<br><br>\n\t\t\t%s<br><br>%s</p>' % (L["intro"], L["intro2"], L["learn"]) + h[j:]
    # English-only blocks
    h = re.sub(r"\s*<!-- ANDROID-TESTERS-BANNER -->.*?<!-- /ANDROID-TESTERS-BANNER -->", "", h, flags=re.S)
    h = re.sub(r"\s*<!-- PC-SEO-EN -->.*?<!-- /PC-SEO-EN -->", "", h, flags=re.S)   # English-only how-to / related box + FAQ JSON-LD (build_percentage_guides.py era, 2026-12-02)
    # "Type it in words": this language's box and script in place of the English ones
    a = h.index("<!-- PC-ASK:"); b = h.index("<!-- /PC-ASK -->", a) + len("<!-- /PC-ASK -->")
    h = h[:a] + ask_html(code) + h[b:]
    a = h.index("<!-- PC-ASK-JS -->"); b = h.index("<!-- /PC-ASK-JS -->", a) + len("<!-- /PC-ASK-JS -->")
    h = h[:a] + ask_js(code) + h[b:]
    rep('<div id="share-calc-button" class="button button--share-calc">Share Calculations</div>',
        '<div id="share-calc-button" class="button button--share-calc">%s</div>' % L["share"])
    # the 10 calculations
    for n, tpl in list(L["eq"].items()) + [(11, between_eq(code))]:
        a = h.index('<div class="equation" id="equation-%d">' % n)
        b = h.index('<div class="equation" id="equation-%d">' % (n + 1)) if n < 11 else h.index('<div class="hide-div-button button selected">Important Notes')
        block = h[a:b]
        if n == 6:
            assert "<span>Percentage of the mixed fraction:&nbsp;</span>" in block
            block = block.replace("<span>Percentage of the mixed fraction:&nbsp;</span>", "<span>%s&nbsp;</span>" % tpl)
            block = block.replace('aria-label="of the mixed fraction"', 'aria-label="%s"' % esc(tpl.rstrip(": ")))
        else:
            x = block.index('<div class="eq-text">')
            y = block.rindex("</div>", x, block.index('<div class="input-container">')) + 6   # the eq-text div ends just before the answer box
            eqtext = block[x:y]
            inputs = re.findall(r"<input [^>]*>", eqtext)
            assert len(inputs) == (3 if n == 11 else 2), (code, n, inputs)
            plain = re.sub(r"\{[ABC]\}", "…", tpl).replace("  ", " ")
            inputs = [re.sub(r'aria-label="[^"]*"', 'aria-label="%s"' % esc(plain + " (%s)" % "ABC"[k]), inp) for k, inp in enumerate(inputs)]
            body, ordered = sentence(tpl, inputs)
            new = ('<div class="eq-text" data-ord style="display:flex;flex-wrap:wrap;align-items:center">' if ordered else '<div class="eq-text">') \
                + '<div class="button-icon question-mark-button">?</div>' + body + "</div>"
            block = block[:x] + new + block[y:]
        block = block.replace('<span class="text--answer">Answer:&nbsp;</span>', '<span class="text--answer">%s&nbsp;</span>' % L["answer"])
        block = block.replace("<span>Formula:&nbsp;&nbsp;", "<span>%s&nbsp;&nbsp;" % L["formula"])
        h = h[:a] + block + h[b:]
    assert "Answer:&nbsp;" not in h and "Formula:&nbsp;" not in h, code
    # Important Notes box
    a = h.index('<div class="hide-div-button button selected">Important Notes on our Percentage Calculator</div>')
    # the box's own closing </div> is the first </div> after its last <p>
    b = h.index("</div>", h.rindex("</p>", a, h.index("<!-- PC (Responsive/Rectangle) Matched Content -->"))) + 6
    h = h[:a] + '<div class="hide-div-button button selected">%s</div>\n\t<div class="box-border">\n\t\t%s\n\t</div>' % (L["notes_btn"], L["notes"]) + h[b:]
    # links to this language's guide pages (build_percentage_guides.py / percentage_guides_i18n.py), just above the Important Notes box
    import percentage_guides_i18n as GI
    T = GI.LANGS[code]
    bidi = GI.iso if L.get("rtl") else (lambda s: s)
    links = "".join('<a href="/%s/%s">%s</a>' % (L["slug"], T["g"][k]["slug"], esc(bidi(T["g"][k]["h1"]))) for k in ("of", "whatpct", "change", "diff", "reverse", "discount", "pofp", "between"))
    box = ('<!-- PC-GUIDES --><style>.pcs-rel{display:grid;grid-template-columns:repeat(auto-fill,minmax(12.5em,1fr));gap:0.5em;margin:0.5em 0 0.3em}.pcs-rel a{display:block;padding:0.55em 0.8em;border:1px solid #b9cbe0;border-radius:0.4em;color:#1d5a91;font-weight:700;text-decoration:none;line-height:1.3}.pcs-rel a:hover{background:#eef6fd}'
           'html body.dark-mode .pcs-rel a{color:#9fcbf2;border-color:#4a5868}html body.dark-mode .pcs-rel a:hover{background:#2f3b48}</style>'
           '<div class="box-border" id="pc-guides"><h2 class="header2 header2--top">%s</h2><div class="pcs-rel">%s</div></div><!-- /PC-GUIDES -->\n\t' % (T["ui"]["more"], links))
    a = h.index('<div class="hide-div-button button selected">%s</div>' % L["notes_btn"])
    h = h[:a] + box + h[a:]
    # the English word-problem line under the calculations -> this language's line, linking the guide box above
    h, nst = re.subn(r"<!-- PC-STUCK -->.*?<!-- /PC-STUCK -->", lambda m: '<!-- PC-STUCK --><p class="pc-stuck">%s</p><!-- /PC-STUCK -->' % _HOW[code][2], h, flags=re.S)
    assert nst == 1, code
    # strings for js/percentagecalculator.js (must exist before it loads)
    cfg = dict(L["js"]); cfg.update(SAY_JS[code]); cfg.update(CHART_JS[code]); cfg.update(KIT_JS[code]); cfg.update(BIG_JS[code]); cfg.update(HOW_JS[code]); cfg.update(LAY_JS[code]); cfg = dict(MINE_JS[code], **cfg); cfg["__dec"] = L["dec"]; cfg["__path"] = "/" + L["slug"]; cfg["__say"] = {str(k): v for k, v in SAY[code].items()}
    rep('<script src="/percentagecalculator/js/pc-kit.js',   # all page scripts are deferred (2026-12-05), so this inline one runs first
        '<script>window.PC_I18N = %s;</script><script src="/percentagecalculator/js/pc-kit.js' % json.dumps(cfg, ensure_ascii=False))
    if L.get("rtl"):
        rep('<h1 class="page-title">', '<h1 class="page-title" dir="rtl">')
        rep('<p class="page-description">', '<p class="page-description" dir="rtl">')
        rep('<div id="main-content">', '<div id="main-content" dir="rtl">')
        rep('<div class="hide-div-button button selected">%s</div>\n\t<div class="box-border">' % L["notes_btn"],
            '<div class="hide-div-button button selected" dir="rtl">%s</div>\n\t<div class="box-border" dir="rtl">' % L["notes_btn"])
        rep('<div class="box-border" id="pc-guides"><h2 class="header2 header2--top">%s</h2><div class="pcs-rel">' % T["ui"]["more"],
            '<div class="box-border" id="pc-guides" dir="rtl"><h2 class="header2 header2--top">%s</h2><div class="pcs-rel">' % T["ui"]["more"])
        rep("</head>", RTL_CSS + "</head>")
    h = put_shared(h, code)
    h = h.replace("<!DOCTYPE html>", "<!DOCTYPE html><!-- GENERATED by build_percentage_translations.py from percentagecalculator/index.html: do not edit by hand -->", 1) \
        if "GENERATED by build_percentage_translations.py" not in h else h
    return h


def main():
    src = SRC.read_text(encoding="utf-8")
    for code in LANGS:
        L = LANGS[code]
        out = translate(src, code)
        p = SITE / L["slug"] / "index.html"
        old = p.read_text(encoding="utf-8") if p.exists() else None
        print("%-30s %s (%d bytes)" % (L["slug"], "unchanged" if old == out else ("new" if old is None else "updated"), len(out)))
        if APPLY and old != out:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(out, encoding="utf-8")
    en = put_shared(src, "en")
    print("%-30s %s" % ("percentagecalculator (hreflang + switcher)", "unchanged" if en == src else "updated"))
    if APPLY and en != src:
        SRC.write_text(en, encoding="utf-8")
    print("" if APPLY else "(dry run -- pass --apply)")


if __name__ == "__main__":
    main()
