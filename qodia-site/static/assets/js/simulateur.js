/* Qodia pour les agences : simulateur de rémunération (estimation indicative, € HT) */
(function () {
  var root = document.querySelector("[data-sim]");
  if (!root) return;
  var TRANCHES = [[10000, 0.15], [30000, 0.10], [Infinity, 0.05]], PLAFOND = 6000;
  var REC_TAUX = 0.10, REC_PLAFOND = 200, REC_MOIS = 12;
  var APPORT = 0.08, APPORT_PLAFOND = 4000, QODIA_LEAD = 0.05;
  var fmt = function (n) { return Math.round(n).toLocaleString("fr-FR") + " € HT"; };
  var pct = function (n) { return (Math.round(n * 1000) / 10).toLocaleString("fr-FR") + " %"; };
  var num = function (id) { var v = parseFloat(String(document.getElementById(id).value).replace(",", ".")); return isFinite(v) && v > 0 ? v : 0; };
  var out = function (k) { return root.querySelector('[data-out="' + k + '"]'); };
  function degressif(total) {
    var c = 0, bas = 0;
    for (var i = 0; i < TRANCHES.length && total > bas; i++) { c += (Math.min(total, TRANCHES[i][0]) - bas) * TRANCHES[i][1]; bas = TRANCHES[i][0]; }
    return Math.min(c, PLAFOND);
  }
  function type() { return (root.querySelector('input[name="sim-type"]:checked') || {}).value || "mission"; }
  function calc() {
    var t = type(), total = 0, qodia = 0, apport = 0, note = "";
    root.querySelectorAll(".sim__inputs").forEach(function (el) { el.hidden = el.dataset.for !== t; });
    root.querySelector('[data-show="lead"]').hidden = t !== "lead";
    if (t === "mission") {
      total = num("sim-forfait") || num("sim-tjm") * num("sim-jours");
      qodia = degressif(total);
      note = qodia >= PLAFOND ? "Plafond de 6 000 € HT atteint." : "15 % jusqu'à 10 000 €, 10 % de 10 000 à 30 000 €, 5 % au-delà.";
    } else if (t === "recurrent") {
      var m = num("sim-mensuel"), mois = Math.max(1, Math.round(num("sim-mois") || 1));
      total = m * mois;
      qodia = Math.min(m * REC_TAUX, REC_PLAFOND) * Math.min(mois, REC_MOIS);
      note = "10 % par mois, plafonnés à 200 € HT, sur les 12 premiers mois" + (mois > REC_MOIS ? " : rien au-delà." : ".");
    } else {
      total = num("sim-lead");
      apport = Math.min(total * APPORT, APPORT_PLAFOND);
      qodia = total * QODIA_LEAD;
      note = "L'apporteur touche 8 % (4 000 € HT au plus) ; Qodia prend 5 % au lieu de sa grille habituelle.";
    }
    out("total").textContent = fmt(total);
    out("qodia").textContent = fmt(qodia);
    out("taux").textContent = total ? "soit " + pct(qodia / total) : "";
    out("apport").textContent = fmt(apport);
    out("netlabel").textContent = t === "lead" ? "Pour l'agence ou le freelance qui réalise" : "Pour l'agence ou le freelance";
    out("net").textContent = fmt(Math.max(0, total - qodia - apport));
    out("note").textContent = note;
  }
  root.addEventListener("input", calc);
  root.addEventListener("change", calc);
  calc();
})();
