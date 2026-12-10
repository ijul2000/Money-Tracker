/* =========================================================
   Money Tracker - script.js
   ========================================================= */
(function () {
  "use strict";

  // URL Web App Google Apps Script (Deploy > Web app > salin URL berakhir /exec)
  var SHEET_URL = "https://script.google.com/macros/s/AKfycbwih6nimzaC79N9YP3CsaaEyagJuYdMmSF2-l41Kr_WYZl7A3xk9rnu4jbWObdf4VZvSw/exec";

  var PAGES = ["dashboard", "income", "expense"];
  var TITLES = {
    dashboard: "Overview",
    income: "Income",
    expense: "Expense"
  };

  var addButtons = Array.prototype.slice.call(document.querySelectorAll('[data-action="add"]'));

  /* ---------- Senarai rekod Income & Expense (dari Google Sheet) ---------- */
  var MAX_ROWS = 31;   // had rekod yang dipaparkan
  var MONTH_NAMES = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai",
                     "Ogos", "September", "Oktober", "November", "Disember"];
  var MONTHS = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
  var nowDate = new Date();

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;   // textContent: selamat daripada HTML dalam note
    return n;
  }

  function option(value, label) {
    var o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    return o;
  }

  function fmtDate(iso) {
    var p = String(iso).split("-");
    if (p.length !== 3 || !MONTHS[Number(p[1]) - 1]) return String(iso);
    return Number(p[2]) + " " + MONTHS[Number(p[1]) - 1] + " " + p[0];
  }

  function fmtNum(n) {
    return Number(n).toLocaleString("en-MY", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function fmtMoney(n) {
    return "RM " + fmtNum(n);
  }

  function catLabel(type, key) {
    var c = CATEGORIES[type] && CATEGORIES[type][key];
    return c ? c.title : String(key);
  }

  // Satu halaman rekod (income atau expense): penapis, kad jumlah, senarai
  function createRecordsPage(type) {
    var SIGN = (type === "income") ? "+ " : "\u2212 ";
    var listEl = document.getElementById(type + "List");
    var monthSel = document.getElementById(type + "Month");
    var yearSel = document.getElementById(type + "Year");
    var totalEl = document.getElementById(type + "TotalValue");

    var rows = [];
    var loaded = false;
    var loading = false;
    var reload = false;

    // Lalai: bulan & tahun semasa
    var filterMonth = String(nowDate.getMonth() + 1).padStart(2, "0");
    var filterYear = String(nowDate.getFullYear());

    function setTotal(total) {
      if (totalEl) totalEl.textContent = (total == null) ? "\u2014" : fmtNum(total);
    }

    // Pecahan ikut kategori: amount + peratus (hanya jika kad ada ruang untuknya)
    var bdEl = document.getElementById(type + "Breakdown");

    function setBreakdown(list) {
      if (!bdEl) return;
      bdEl.textContent = "";

      var byCat = {};
      var sumAll = 0;
      list.forEach(function (r) {
        var amt = Number(r.amount || 0);
        if (!(amt > 0)) return;
        var k = r.category || "lain";
        byCat[k] = (byCat[k] || 0) + amt;
        sumAll += amt;
      });
      if (!sumAll) return;

      Object.keys(byCat).map(function (k) {
        return { key: k, value: byCat[k] };
      }).sort(function (a, b) { return b.value - a.value; })
        .forEach(function (it) {
          var pct = it.value / sumAll * 100;
          var li = el("li", "bd-item");
          li.appendChild(el("span", "bd-name", catLabel(type, it.key)));
          li.appendChild(el("span", "bd-amt", "RM " + fmtNum(it.value)));
          li.appendChild(el("span", "bd-pct", (pct < 1 ? "<1" : String(Math.round(pct))) + "%"));
          var bar = el("span", "bd-bar");
          bar.setAttribute("aria-hidden", "true");
          var fill = document.createElement("i");
          fill.style.width = Math.max(2, Math.round(pct)) + "%";
          bar.appendChild(fill);
          li.appendChild(bar);
          bdEl.appendChild(li);
        });
    }

    function renderState(msg, withRetry) {
      listEl.textContent = "";
      var box = el("div", "panel");
      box.appendChild(el("p", null, msg));
      if (withRetry) {
        var btn = el("button", "btn-retry", "Cuba lagi");
        btn.type = "button";
        btn.setAttribute("data-retry", type);
        box.appendChild(btn);
      }
      listEl.appendChild(box);
    }

    // Pilihan bulan (tetap)
    function buildMonthOptions() {
      if (!monthSel) return;
      monthSel.textContent = "";
      monthSel.appendChild(option("all", "Semua bulan"));
      MONTH_NAMES.forEach(function (name, i) {
        monthSel.appendChild(option(String(i + 1).padStart(2, "0"), name));
      });
      monthSel.value = filterMonth;
    }

    // Pilihan tahun: tahun yang ada dalam data + tahun semasa
    function buildYearOptions() {
      if (!yearSel) return;
      var years = {};
      years[String(nowDate.getFullYear())] = true;
      rows.forEach(function (r) {
        var y = String(r.date).slice(0, 4);
        if (/^\d{4}$/.test(y)) years[y] = true;
      });
      var list = Object.keys(years).sort().reverse();

      yearSel.textContent = "";
      yearSel.appendChild(option("all", "Semua tahun"));
      list.forEach(function (y) { yearSel.appendChild(option(y, y)); });

      if (filterYear !== "all" && !years[filterYear]) filterYear = "all";
      yearSel.value = filterYear;
    }

    function periodLabel() {
      var m = filterMonth !== "all" ? MONTH_NAMES[Number(filterMonth) - 1] : "";
      var y = filterYear !== "all" ? filterYear : "";
      if (m && y) return m + " " + y;
      if (m) return "bulan " + m;
      if (y) return "tahun " + y;
      return "";
    }

    function render() {
      buildYearOptions();

      if (!rows.length) {
        setTotal(0);
        setBreakdown([]);
        renderState("Belum ada rekod " + type + ". Tekan Add Transaction untuk mula.");
        return;
      }

      // Tapis ikut bulan & tahun yang dipilih
      var filtered = rows.filter(function (r) {
        var d = String(r.date);
        if (filterYear !== "all" && d.slice(0, 4) !== filterYear) return false;
        if (filterMonth !== "all" && d.slice(5, 7) !== filterMonth) return false;
        return true;
      });

      // Jumlah dikira daripada semua rekod yang sepadan dengan penapis
      var total = filtered.reduce(function (s, r) { return s + Number(r.amount || 0); }, 0);
      setTotal(total);
      setBreakdown(filtered);

      if (!filtered.length) {
        var label = periodLabel();
        renderState("Tiada rekod " + type + (label ? " untuk " + label : "") + ".");
        return;
      }

      filtered.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return String(a.timestamp) < String(b.timestamp) ? 1 : -1;
      });

      var shown = filtered.slice(0, MAX_ROWS);

      listEl.textContent = "";

      var head = el("div", "records-head");
      head.setAttribute("aria-hidden", "true");
      ["Tarikh", "Kategori", "Note", "Amount"].forEach(function (t) {
        head.appendChild(el("span", null, t));
      });
      listEl.appendChild(head);

      var list = el("div", "records");
      shown.forEach(function (r, i) {
        var item = el("article", "record record--" + type);
        item.style.setProperty("--i", Math.min(i, 12));

        item.appendChild(el("span", "record-date", fmtDate(r.date)));
        item.appendChild(el("span", "record-cat", catLabel(type, r.category)));

        var note = String(r.note == null ? "" : r.note).replace(/^'(?=[=+\-@])/, "");
        item.appendChild(el("span", note ? "record-note" : "record-note is-empty", note || "\u2014"));

        item.appendChild(el("span", "record-amount", SIGN + fmtMoney(r.amount)));
        list.appendChild(item);
      });
      listEl.appendChild(list);

      if (filtered.length > MAX_ROWS) {
        listEl.appendChild(el("p", "records-note",
          "Menunjukkan " + MAX_ROWS + " rekod terbaru daripada " + filtered.length +
          ". Pilih bulan tertentu untuk kecilkan senarai."));
      }
    }

    function load() {
      if (!listEl) return;
      if (!SHEET_URL) {
        renderState("URL Google Sheet belum diset dalam script.js.");
        return;
      }
      if (loading) { reload = true; return; }

      loading = true;
      if (!loaded) renderState("Memuatkan rekod...");

      var url = SHEET_URL + (SHEET_URL.indexOf("?") === -1 ? "?" : "&") +
                "action=list&t=" + Date.now();

      fetch(url).then(function (res) {
        if (!res.ok) throw new Error("Server " + res.status);
        return res.json();
      }).then(function (out) {
        if (!out || !out.ok) throw new Error((out && out.error) || "Ralat tidak diketahui");
        rows = out[type] || [];
        loaded = true;
        render();
      }).catch(function () {
        if (!loaded) {
          renderState("Gagal memuatkan rekod " + type + ".", true);
        } else {
          showToast("Gagal kemas kini senarai", true);
        }
      }).then(function () {
        loading = false;
        if (reload) { reload = false; load(); }
      });
    }

    buildMonthOptions();
    buildYearOptions();

    if (monthSel) {
      monthSel.addEventListener("change", function () {
        filterMonth = monthSel.value;
        if (loaded) render();
      });
    }
    if (yearSel) {
      yearSel.addEventListener("change", function () {
        filterYear = yearSel.value;
        if (loaded) render();
      });
    }
    if (listEl) {
      listEl.addEventListener("click", function (e) {
        if (e.target.closest("[data-retry]")) load();
      });
    }

    return { load: load };
  }

  var recordPages = {
    income: createRecordsPage("income"),
    expense: createRecordsPage("expense")
  };

  /* ---------- Overview: jumlah ikut bulan & tahun ---------- */
  var overview = (function () {
    var monthSel = document.getElementById("overviewMonth");
    var yearSel = document.getElementById("overviewYear");
    var panel = document.getElementById("ovPanel");
    var panelText = document.getElementById("ovPanelText");
    var cfCard = document.getElementById("cfCard");
    var cfChart = document.getElementById("cfChart");
    var cfTip = document.getElementById("cfTip");
    var cfNet = document.getElementById("cfNet");
    var cfBuckets = [];

    var data = { income: [], expense: [] };
    var loaded = false;
    var loading = false;
    var reload = false;
    var failCount = 0;

    // Lalai: bulan & tahun semasa
    var filterMonth = String(nowDate.getMonth() + 1).padStart(2, "0");
    var filterYear = String(nowDate.getFullYear());

    function buildMonths() {
      if (!monthSel) return;
      monthSel.textContent = "";
      monthSel.appendChild(option("all", "Semua"));
      MONTH_NAMES.forEach(function (name, i) {
        monthSel.appendChild(option(String(i + 1).padStart(2, "0"), name));
      });
      monthSel.value = filterMonth;
    }

    function buildYears() {
      if (!yearSel) return;
      var years = {};
      years[String(nowDate.getFullYear())] = true;
      data.income.concat(data.expense).forEach(function (r) {
        var y = String(r.date).slice(0, 4);
        if (/^\d{4}$/.test(y)) years[y] = true;
      });
      yearSel.textContent = "";
      yearSel.appendChild(option("all", "Semua"));
      Object.keys(years).sort().reverse().forEach(function (y) {
        yearSel.appendChild(option(y, y));
      });
      if (filterYear !== "all" && !years[filterYear]) filterYear = "all";
      yearSel.value = filterYear;
    }

    function inPeriod(r) {
      var d = String(r.date);
      if (filterYear !== "all" && d.slice(0, 4) !== filterYear) return false;
      if (filterMonth !== "all" && d.slice(5, 7) !== filterMonth) return false;
      return true;
    }

    function sum(list) {
      return list.reduce(function (s, r) { return s + Number(r.amount || 0); }, 0);
    }

    function periodLabel() {
      var m = filterMonth !== "all" ? MONTH_NAMES[Number(filterMonth) - 1] : "";
      var y = filterYear !== "all" ? filterYear : "";
      if (m && y) return m + " " + y;
      if (m) return "bulan " + m;
      if (y) return "tahun " + y;
      return "";
    }

    function showPanel(msg) {
      if (!panel) return;
      if (msg) {
        panelText.textContent = msg;
        panel.hidden = false;
      } else {
        panel.hidden = true;
      }
    }

    /* ----- Cash flow: kumpulan data ikut tempoh ----- */
    function buildBuckets(inc, exp) {
      var buckets = [];
      var map = {};
      function add(key, label, title) {
        map[key] = { label: label, title: title, inflow: 0, outflow: 0 };
        buckets.push(map[key]);
      }

      if (filterMonth !== "all" && filterYear !== "all") {
        // Bulan tertentu -> ikut minggu (1-7, 8-14, 15-21, 22-28, 29+)
        var days = new Date(Number(filterYear), Number(filterMonth), 0).getDate();
        var weeks = Math.ceil(days / 7);
        for (var w = 0; w < weeks; w++) {
          var from = w * 7 + 1;
          var to = Math.min(from + 6, days);
          add("w" + w, "M" + (w + 1), "Minggu " + (w + 1) + " (" + from + "\u2013" + to + ")");
        }
        var keyOf = function (d) {
          return "w" + Math.min(Math.floor((Number(d.slice(8, 10)) - 1) / 7), weeks - 1);
        };
        return fill(keyOf);
      }

      if (filterMonth === "all" && filterYear !== "all") {
        // Setahun -> ikut bulan
        MONTHS.forEach(function (m, i) { add(String(i + 1).padStart(2, "0"), m, MONTH_NAMES[i] + " " + filterYear); });
        return fill(function (d) { return d.slice(5, 7); });
      }

      if (filterMonth !== "all") {
        // Bulan tertentu, semua tahun -> ikut tahun
        var ys = {};
        inc.concat(exp).forEach(function (r) { ys[String(r.date).slice(0, 4)] = true; });
        Object.keys(ys).sort().forEach(function (y) { add(y, y, MONTH_NAMES[Number(filterMonth) - 1] + " " + y); });
        return fill(function (d) { return d.slice(0, 4); });
      }

      // Semua -> ikut tahun
      var yrs = {};
      inc.concat(exp).forEach(function (r) { yrs[String(r.date).slice(0, 4)] = true; });
      Object.keys(yrs).sort().forEach(function (y) { add(y, y, "Tahun " + y); });
      return fill(function (d) { return d.slice(0, 4); });

      function fill(keyOf) {
        inc.forEach(function (r) {
          var b = map[keyOf(String(r.date))];
          if (b) b.inflow += Number(r.amount || 0);
        });
        exp.forEach(function (r) {
          var b = map[keyOf(String(r.date))];
          if (b) b.outflow += Number(r.amount || 0);
        });
        return buckets;
      }
    }

    function shortNum(n) {
      if (n >= 1000000) return (n / 1000000).toFixed(n % 1000000 ? 1 : 0) + "j";
      if (n >= 1000) return (n / 1000).toFixed(n % 1000 ? 1 : 0) + "k";
      return String(Math.round(n));
    }

    function niceMax(v) {
      if (v <= 0) return 100;
      var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
      var f = v / p;
      var step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
      return step * p;
    }

    function svgEl(name, attrs) {
      var el = document.createElementNS("http://www.w3.org/2000/svg", name);
      Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
      return el;
    }

    function drawChart() {
      if (!cfChart || !cfBuckets.length) return;
      var W = cfChart.clientWidth;
      if (!W) return;                       // masih tersembunyi
      var H = W < 420 ? 220 : 260;
      var padL = 40, padR = 6, padT = 10, padB = 26;
      var plotW = W - padL - padR;
      var plotH = H - padT - padB;

      var maxVal = 0;
      cfBuckets.forEach(function (b) { maxVal = Math.max(maxVal, b.inflow, b.outflow); });
      var top = niceMax(maxVal);

      var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H });

      // Garisan grid + label paksi Y
      for (var g = 0; g <= 4; g++) {
        var val = top * g / 4;
        var y = padT + plotH - (plotH * g / 4);
        svg.appendChild(svgEl("line", { x1: padL, x2: W - padR, y1: y, y2: y, "class": "cf-grid" }));
        var t = svgEl("text", { x: padL - 6, y: y + 4, "text-anchor": "end", "class": "cf-axis" });
        t.textContent = shortNum(val);
        svg.appendChild(t);
      }

      var n = cfBuckets.length;
      var slot = plotW / n;
      var barW = Math.max(4, Math.min(26, slot * 0.34));
      var gap = Math.max(2, barW * 0.15);

      cfBuckets.forEach(function (b, i) {
        var cx = padL + slot * i + slot / 2;
        var col = svgEl("g", { "class": "cf-col", "data-i": i });

        function bar(value, cls, x) {
          var h = top ? (value / top) * plotH : 0;
          if (value > 0 && h < 2) h = 2;
          var r = svgEl("rect", {
            x: x, y: padT + plotH - h, width: barW, height: h,
            rx: Math.min(4, barW / 2), "class": "cf-bar " + cls
          });
          col.appendChild(r);
        }
        bar(b.inflow, "cf-bar--in", cx - barW - gap / 2);
        bar(b.outflow, "cf-bar--out", cx + gap / 2);

        // Label paksi X (jarangkan kalau banyak)
        var lbl = svgEl("text", { x: cx, y: H - 8, "text-anchor": "middle", "class": "cf-axis" });
        lbl.textContent = b.label;
        col.appendChild(lbl);

        // Kawasan sentuh/hover
        col.appendChild(svgEl("rect", { x: cx - slot / 2, y: padT, width: slot, height: plotH + padB, "class": "cf-hit" }));
        svg.appendChild(col);
      });

      cfChart.textContent = "";
      cfChart.appendChild(svg);
    }

    function showTip(i, colEl) {
      var b = cfBuckets[i];
      if (!b || !cfTip) return;
      cfTip.textContent = "";
      var t = document.createElement("strong");
      t.textContent = b.title;
      var a = document.createElement("div");
      a.className = "in";
      a.textContent = "Inflow: RM " + fmtNum(b.inflow);
      var o = document.createElement("div");
      o.className = "out";
      o.textContent = "Outflow: RM " + fmtNum(b.outflow);
      cfTip.appendChild(t); cfTip.appendChild(a); cfTip.appendChild(o);
      cfTip.hidden = false;

      var cardRect = cfCard.getBoundingClientRect();
      var colRect = colEl.getBoundingClientRect();
      var tipW = cfTip.offsetWidth;
      var left = colRect.left - cardRect.left + colRect.width / 2 - tipW / 2;
      left = Math.max(8, Math.min(left, cardRect.width - tipW - 8));
      cfTip.style.left = left + "px";
      cfTip.style.top = (colRect.top - cardRect.top - cfTip.offsetHeight - 6) + "px";
    }

    function hideTip() {
      if (cfTip) cfTip.hidden = true;
      var act = cfChart && cfChart.querySelector(".is-active");
      if (act) act.classList.remove("is-active");
    }

    function renderCashFlow(inc, exp, totalInc, totalExp) {
      if (!cfCard) return;
      if (!inc.length && !exp.length) { cfCard.hidden = true; return; }

      cfBuckets = buildBuckets(inc, exp);
      cfCard.hidden = false;
      hideTip();
      drawChart();

      if (cfNet) {
        var net = totalInc - totalExp;
        cfNet.textContent = "";
        cfNet.appendChild(document.createTextNode("Aliran bersih: "));
        var st = document.createElement("strong");
        st.textContent = (net < 0 ? "\u2212" : "+") + "RM " + fmtNum(Math.abs(net));
        cfNet.appendChild(st);
      }
    }

    if (cfChart) {
      cfChart.addEventListener("click", function (ev) {
        var col = ev.target.closest && ev.target.closest(".cf-col");
        if (!col) { hideTip(); return; }
        hideTip();
        col.classList.add("is-active");
        showTip(Number(col.getAttribute("data-i")), col);
      });
      cfChart.addEventListener("mouseover", function (ev) {
        var col = ev.target.closest && ev.target.closest(".cf-col");
        if (col) showTip(Number(col.getAttribute("data-i")), col);
      });
      cfChart.addEventListener("mouseleave", hideTip);
      document.addEventListener("click", function (ev) {
        if (cfCard && !cfCard.contains(ev.target)) hideTip();
      });

      // Lukis semula bila saiz berubah (juga bila dashboard baru dipaparkan)
      var lastW = 0;
      if (window.ResizeObserver) {
        new ResizeObserver(function () {
          var w = cfChart.clientWidth;
          if (w && w !== lastW) { lastW = w; drawChart(); }
        }).observe(cfChart);
      } else {
        window.addEventListener("resize", drawChart);
      }
    }

    /* ----- Donat income / expense (satu warna, jumlah di tengah) ----- */
    var dn = {
      income:  { chart: document.getElementById("dnIncomeChart"),
                 total: document.getElementById("dnIncomeTotal"),
                 color: "var(--income)" },
      expense: { chart: document.getElementById("dnExpenseChart"),
                 total: document.getElementById("dnExpenseTotal"),
                 color: "var(--expense)" }
    };
    var dnGrid = document.getElementById("dnGrid");

    function drawDonut(type, total) {
      var ui = dn[type];
      if (!ui || !ui.chart) return;

      ui.total.textContent = fmtNum(total);
      ui.total.classList.toggle("is-long", ui.total.textContent.length > 9);

      var svg = svgEl("svg", { viewBox: "0 0 120 120" });
      svg.appendChild(svgEl("circle", {
        cx: 60, cy: 60, r: 46, "stroke-width": 15, "class": "dn-ring",
        stroke: ui.color, fill: "none", opacity: total > 0 ? 1 : 0.25
      }));
      ui.chart.textContent = "";
      ui.chart.appendChild(svg);
    }

    function renderDonuts(inc, exp) {
      if (!dnGrid) return;
      if (!inc.length && !exp.length) { dnGrid.hidden = true; return; }
      dnGrid.hidden = false;
      drawDonut("income", sum(inc));
      drawDonut("expense", sum(exp));
    }

    /* ----- 2 kad ringkasan di atas Overview ----- */
    function setStat(id, value, sub, signed) {
      var v = document.getElementById(id);
      var s = document.getElementById(id + "Sub");
      if (v) {
        v.textContent = (signed && value < 0 ? "\u2212" : "") + fmtNum(Math.abs(value));
        v.classList.toggle("is-neg", !!signed && value < 0);
      }
      if (s) s.textContent = sub;
    }

    function renderStats() {
      // Semua kad: jumlah keseluruhan semua rekod (tiada penapis bulan / tahun)
      setStat("statBalance", sum(data.income) - sum(data.expense), "", true);
      // Kad Simpanan diisi dalam renderAccounts (jumlah baki akaun jenis Simpanan)
    }

    function render() {
      buildYears();
      var inc = data.income.filter(inPeriod);
      var exp = data.expense.filter(inPeriod);
      var totalInc = sum(inc);
      var totalExp = sum(exp);

      renderCashFlow(inc, exp, totalInc, totalExp);
      renderDonuts(inc, exp);
      renderStats();

      if (!inc.length && !exp.length) {
        var label = periodLabel();
        showPanel("Tiada rekod" + (label ? " untuk " + label : "") + ".");
      } else {
        showPanel(null);
      }
    }

    function load() {
      if (!SHEET_URL) {
        showPanel("URL Google Sheet belum diset dalam script.js.");
        return;
      }
      if (loading) { reload = true; return; }
      loading = true;

      var url = SHEET_URL + (SHEET_URL.indexOf("?") === -1 ? "?" : "&") +
                "action=list&t=" + Date.now();

      fetch(url).then(function (res) {
        if (!res.ok) throw new Error("Server " + res.status);
        return res.json();
      }).then(function (out) {
        if (!out || !out.ok) throw new Error((out && out.error) || "Ralat tidak diketahui");
        data.income = out.income || [];
        data.expense = out.expense || [];
        loaded = true;
        failCount = 0;
        // Ralat lukisan tidak boleh disalah anggap sebagai ralat rangkaian
        try { render(); } catch (err) {
          if (window.console) console.error("Overview render:", err);
        }
      }).catch(function () {
        failCount++;
        // Rangkaian telefon sering tersangkut sekejap ketika refresh: cuba sekali lagi dulu
        if (failCount < 2) {
          setTimeout(load, 1500);
          return;
        }
        if (!loaded) {
          if (cfCard) cfCard.hidden = true;
          if (dnGrid) dnGrid.hidden = true;
          showPanel("Gagal memuatkan data.");
        } else {
          showToast("Gagal kemas kini overview", true);
        }
      }).then(function () {
        loading = false;
        if (reload) { reload = false; load(); }
      });
    }

    buildMonths();
    buildYears();

    if (monthSel) {
      monthSel.addEventListener("change", function () {
        filterMonth = monthSel.value;
        if (loaded) render();
      });
    }
    if (yearSel) {
      yearSel.addEventListener("change", function () {
        filterYear = yearSel.value;
        if (loaded) render();
      });
    }

    return { load: load };
  })();

  /* ---------- Ingat halaman terakhir (kekal selepas refresh) ---------- */
  var STORE_KEY = "moneyTracker.page";

  function savePage(page) {
    try { localStorage.setItem(STORE_KEY, page); } catch (e) { /* storan tidak tersedia */ }
  }

  function savedPage() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }

  /* ---------- Satu halaman: semua bahagian dipaparkan serentak ---------- */
  function goTo(id) {
    var t = document.getElementById(id);
    if (t && t.scrollIntoView) t.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- Kad di Overview yang boleh diklik -> buka halaman berkaitan ---------- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-goto]"), function (el) {
    function go() {
      goTo(el.getAttribute("data-goto"));
    }
    el.addEventListener("click", go);
    el.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        go();
      }
    });
  });

  /* ---------- Toast & simpan ke Google Sheet ---------- */
  var toastEl = null;
  var toastTimer = null;

  function showToast(msg, isError) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    // Modal <dialog> berada di "top layer", jadi toast mesti masuk dalam dialog bila ia terbuka
    var host = (modal && modal.open) ? modal : document.body;
    if (toastEl.parentNode !== host) host.appendChild(toastEl);
    toastEl.textContent = msg;
    toastEl.classList.toggle("toast--error", !!isError);
    // reflow supaya animasi main semula
    toastEl.classList.remove("is-show");
    void toastEl.offsetWidth;
    toastEl.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-show");
    }, 3200);
  }

  // Content-Type text/plain supaya tiada preflight CORS (Apps Script tak sokong OPTIONS)
  function saveToSheet(detail) {
    return fetch(SHEET_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(detail)
    }).then(function (res) {
      if (!res.ok) throw new Error("Server " + res.status);
      return res.json();
    }).then(function (out) {
      if (!out || !out.ok) throw new Error((out && out.error) || "Ralat tidak diketahui");
      return out;
    });
  }

  /* ---------- Modal Add Transaction ---------- */
  var modal = document.getElementById("addModal");
  var stepType = document.getElementById("stepType");
  var stepIncome = document.getElementById("stepIncome");
  var stepExpense = document.getElementById("stepExpense");
  var stepForm = document.getElementById("stepForm");
  var txForm = document.getElementById("txForm");
  var formTitle = document.getElementById("txFormTitle");
  var formHint = document.getElementById("txFormHint");
  var currentType = "income";
  var currentCategory = null;

  // Tajuk, penerangan dan contoh note bagi setiap kategori
  var CATEGORIES = {
    income: {
      "salary":       { title: "Salary",       hint: "Isi maklumat gaji.",                placeholder: "Contoh: Gaji bulan Oktober" },
      "overtime":     { title: "Overtime",     hint: "Isi maklumat kerja lebih masa.",    placeholder: "Contoh: OT hujung minggu" },
      "extra-income": { title: "Extra Income", hint: "Isi maklumat pendapatan tambahan.", placeholder: "Contoh: Jual barang terpakai" },
      "balance":      { title: "Balance",      hint: "Isi maklumat baki sedia ada.",      placeholder: "Contoh: Baki bawa dari bulan lepas" },
      "gig":          { title: "Gig / Rider",  hint: "Isi maklumat kerja gig / rider delivery.", placeholder: "Contoh: Pendapatan Grab minggu ini" }
    },
    expense: {
      "food-drink":    { title: "Food & Drink",  hint: "Isi maklumat makan & minum.",       placeholder: "Contoh: Makan tengah hari" },
      "shopping":      { title: "Shopping",      hint: "Isi maklumat membeli-belah.",       placeholder: "Contoh: Baju raya" },
      "home":          { title: "Home",          hint: "Isi maklumat perbelanjaan rumah.",  placeholder: "Contoh: Baiki paip sinki" },
      "bill-fee":      { title: "Bill & Fee",    hint: "Isi maklumat bil & yuran.",         placeholder: "Contoh: Bil elektrik" },
      "entertainment": { title: "Entertainment", hint: "Isi maklumat hiburan.",             placeholder: "Contoh: Tiket wayang" },
      "loan":          { title: "Loan",          hint: "Isi maklumat bayaran pinjaman.",    placeholder: "Contoh: Ansuran kereta" },
      "groceries":     { title: "Groceries",     hint: "Isi maklumat barang dapur.",        placeholder: "Contoh: Barang dapur mingguan" },
      "transport":     { title: "Transport",     hint: "Isi maklumat pengangkutan.",        placeholder: "Contoh: Minyak kereta" },
      "medical":       { title: "Medical",       hint: "Isi maklumat perubatan.",           placeholder: "Contoh: Ubat di farmasi" },
      "other":         { title: "Other",         hint: "Isi maklumat perbelanjaan lain-lain.", placeholder: "Contoh: Hadiah untuk kawan" },
      "savings":       { title: "Savings",       hint: "Isi maklumat simpanan.",            placeholder: "Contoh: Masuk akaun ASB" }
    }
  };

  function setCategory(type, cat) {
    var info = CATEGORIES[type] && CATEGORIES[type][cat];
    if (!info) return false;
    currentType = type;
    currentCategory = cat;
    if (formTitle) formTitle.textContent = info.title;
    if (formHint) formHint.textContent = info.hint;
    if (txForm) txForm.elements.note.placeholder = info.placeholder;
    if (stepForm) stepForm.dataset.kind = type;   // warna borang ikut jenis
    fillAccountSelect();                            // senarai akaun ikut jenis transaksi
    return true;
  }

  // Tukar antara langkah "type", "income"/"expense" (kategori) dan "form" (borang)
  function showStep(name) {
    if (!stepType || !stepIncome) return;
    stepType.hidden = (name !== "type");
    stepIncome.hidden = (name !== "income");
    if (stepExpense) stepExpense.hidden = (name !== "expense");
    if (stepForm) stepForm.hidden = (name !== "form");
  }

  // Tarikh hari ini (zon masa tempatan) dalam format YYYY-MM-DD
  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function resetForm() {
    if (!txForm) return;
    txForm.reset();
    txForm.elements.date.value = todayISO();
  }

  function focusFirst(container, selector) {
    var el = container && container.querySelector(selector);
    if (el) el.focus();
  }

  function openModal() {
    if (!modal) return;
    resetForm();
    showStep("type");
    if (typeof modal.showModal === "function") {
      modal.showModal();
    } else {
      modal.setAttribute("open", "");
    }
    document.documentElement.classList.add("modal-open");
  }

  function closeModal() {
    if (!modal) return;
    if (typeof modal.close === "function") {
      modal.close();
    } else {
      modal.removeAttribute("open");
      document.documentElement.classList.remove("modal-open");
    }
  }

  // Tutup modal dan beritahu halaman apa yang dipilih
  // (borang transaksi boleh disambungkan pada event "transaction-select")
  function pick(type, category) {
    closeModal();
    document.dispatchEvent(new CustomEvent("transaction-select", {
      detail: { type: type, category: category }
    }));
  }

  if (modal) {
    // Buang kunci skrol bila modal ditutup (termasuk dengan Escape)
    modal.addEventListener("close", function () {
      document.documentElement.classList.remove("modal-open");
    });

    // Tekan di luar kotak modal (pada latar gelap) untuk tutup
    modal.addEventListener("click", function (e) {
      if (e.target === modal) closeModal();
    });

    Array.prototype.forEach.call(modal.querySelectorAll("[data-close]"), function (b) {
      b.addEventListener("click", closeModal);
    });

    // Langkah 1: pilih Income atau Expense -> pilih kategori
    Array.prototype.forEach.call(modal.querySelectorAll("[data-type]"), function (b) {
      b.addEventListener("click", function () {
        var isIncome = (b.dataset.type === "income");
        showStep(isIncome ? "income" : "expense");
        focusFirst(isIncome ? stepIncome : stepExpense, ".choice");
      });
    });

    // Langkah 2: kategori Income / Expense
    Array.prototype.forEach.call(modal.querySelectorAll("[data-category]"), function (b) {
      b.addEventListener("click", function () {
        if (setCategory(b.dataset.kind || "income", b.dataset.category)) {
          resetForm();
          showStep("form");
          // Desktop: terus fokus pada Amount. Telefon: jangan fokus automatik
          // supaya date picker / papan kekunci tidak terbuka sendiri.
          if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
            focusFirst(stepForm, "#txAmount");
          }
        } else {
          pick(b.dataset.kind || "income", b.dataset.category);
        }
      });
    });

    // Butang kembali dari borang ke senarai kategori
    Array.prototype.forEach.call(modal.querySelectorAll("[data-back-form]"), function (b) {
      b.addEventListener("click", function () {
        showStep(currentType);
        focusFirst(currentType === "expense" ? stepExpense : stepIncome,
                   '[data-category="' + currentCategory + '"]');
      });
    });

    // Hantar borang (semua kategori income & expense) -> simpan ke Google Sheet
    if (txForm) {
      var submitBtn = txForm.querySelector(".btn-submit");
      submitBtn.addEventListener("click", function () {
        if (!apList.length) showToast("Tambah akaun dahulu di Akaun & Platform", true);
      });

      txForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (txForm.dataset.busy === "1") return;

        var f = txForm.elements;
        var amount = parseFloat(f.amount.value);
        if (!currentCategory || !f.date.value || !(amount > 0)) return;
        if (!f.account || !f.account.value) {
          showToast("Sila pilih akaun", true);
          return;
        }

        var detail = {
          type: currentType,
          category: currentCategory,
          date: f.date.value,
          amount: Math.round(amount * 100) / 100,
          note: f.note.value.trim(),
          account: f.account ? f.account.value : ""
        };

        if (!SHEET_URL) {
          showToast("URL Google Sheet belum diset dalam script.js", true);
          return;
        }

        setBusy(true);
        saveToSheet(detail).then(function () {
          setBusy(false);
          closeModal();
          showToast("Transaksi disimpan");
          document.dispatchEvent(new CustomEvent("transaction-save", { detail: detail }));
          if (recordPages[detail.type]) recordPages[detail.type].load();
          overview.load();
          loadAccounts();
        }).catch(function (err) {
          setBusy(false);
          showToast("Gagal simpan: " + (err && err.message ? err.message : "cuba lagi"), true);
        });
      });

      function setBusy(on) {
        txForm.dataset.busy = on ? "1" : "0";
        if (submitBtn) {
          submitBtn.disabled = on;
          submitBtn.textContent = on ? "Menyimpan..." : "Simpan";
        }
      }
    }

    // Butang kembali
    Array.prototype.forEach.call(modal.querySelectorAll("[data-back]"), function (b) {
      b.addEventListener("click", function () {
        showStep("type");
        focusFirst(stepType, b.closest("#stepExpense") ? '[data-type="expense"]' : '[data-type="income"]');
      });
    });
  }

  // Butang Add Transaction: tutup menu telefon, kemudian buka modal
  addButtons.forEach(function (b) {
    b.addEventListener("click", function () {
      openModal();
    });
  });

  /* ---------- Akaun & Platform ---------- */
  var apGrid = document.getElementById("apGrid");
  var apAddBtn = document.getElementById("apAdd");
  var apModal = document.getElementById("apModal");
  var apForm = document.getElementById("apForm");
  var apErr = document.getElementById("apErr");
  var apMenu = document.getElementById("apMenu");
  var apList = [], apIncome = [], apExpense = [], apTransfer = [];
  var apOpenMenu = null;   // diisi di bawah: buka menu Edit / Padam untuk satu kad

  // Jumlah satu akaun/platform = income - expense yang dikaitkan dengannya
  function apTotal(id) {
    var s = 0;
    apIncome.forEach(function (r) { if (r.account === id) s += Number(r.amount || 0); });
    apExpense.forEach(function (r) { if (r.account === id) s -= Number(r.amount || 0); });
    apTransfer.forEach(function (r) {
      if (r.to === id) s += Number(r.amount || 0);
      if (r.from === id) s -= Number(r.amount || 0);
    });
    return s;
  }

  // Pilihan akaun dalam borang transaksi (income & expense):
  // semua akaun / platform yang ditambah di "Akaun & Platform" akan keluar di sini.
  function fillAccountSelect() {
    var sel = document.getElementById("txAccount");
    var field = document.getElementById("txAccountField");
    if (!sel || !field) return;
    var keep = sel.value;
    sel.textContent = "";
    sel.appendChild(option("", apList.length ? "Pilih akaun" : "Belum ada akaun - tambah dahulu"));
    apList.forEach(function (a) {
      sel.appendChild(option(a.id, apCleanName(a.name) + " (" + apKindLabel(a) + ")"));
    });
    if (keep) sel.value = keep;
    field.hidden = false;
  }

  function apKind(a) { return a.kind === "simpanan" ? "simpanan" : "akaun"; }
  function apKindLabel(a) { return apKind(a) === "simpanan" ? "Simpanan" : "Biasa"; }

  function apCleanName(n) { return String(n == null ? "" : n).replace(/^'(?=[=+\-@])/, ""); }
  function apValidLogo(s) { return /^data:image\/(png|jpeg|webp);base64,/.test(String(s || "")); }
  function apOpenDlg(d) {
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
    document.documentElement.classList.add("modal-open");
  }

  function renderAccounts(list) {
    if (!apGrid || !apAddBtn) return;
    apList = list;
    fillAccountSelect();
    Array.prototype.forEach.call(apGrid.querySelectorAll(".ap-group"), function (n) { n.remove(); });
    // Dua kumpulan berasingan: akaun biasa dan akaun simpanan, setiap satu dengan tajuk sendiri
    var groups = {};
    ["akaun", "simpanan"].forEach(function (k) {
      var items = list.filter(function (a) { return apKind(a) === k; });
      if (!items.length) return;
      var group = el("div", "ap-group");
      var head = el("h3", "ap-group-head", k === "simpanan" ? "Akaun Simpanan" : "Akaun Biasa");
      group.appendChild(head);
      groups[k] = el("div", "ap-group-list");
      group.appendChild(groups[k]);
      apGrid.insertBefore(group, apAddBtn);
    });
    // Kad Baki Semasa = jumlah akaun Biasa; kad Simpanan = jumlah akaun Simpanan
    [["statCurrent", "akaun"], ["statSave", "simpanan"]].forEach(function (c) {
      var box = document.getElementById(c[0]);
      if (!box) return;
      var total = list.reduce(function (s, a) { return apKind(a) === c[1] ? s + apTotal(a.id) : s; }, 0);
      box.textContent = (total < 0 ? "\u2212" : "") + fmtNum(Math.abs(total));
      box.classList.toggle("is-neg", total < 0);
    });
    list.forEach(function (a, i) {
      var kind = apKind(a);
      var name = String(a.name == null ? "" : a.name).replace(/^'(?=[=+\-@])/, "");
      var card = el("button", "ap-card ap-card--" + kind);
      card.type = "button";
      card.setAttribute("aria-label", "Pilihan untuk " + name);
      card.addEventListener("click", function () { openAccHistory(a); });
      card.style.animationDelay = Math.min(i, 12) * 40 + "ms";
      var badge = el("span", "ap-badge", null);
      if (/^data:image\/(png|jpeg|webp);base64,/.test(String(a.logo || ""))) {
        var img = document.createElement("img");
        img.src = a.logo;
        img.alt = "";
        badge.className += " has-logo";
        badge.appendChild(img);
      } else {
        badge.textContent = name.charAt(0).toUpperCase() || "?";
      }
      card.appendChild(badge);
      var text = el("span", "ap-text");
      text.appendChild(el("span", "ap-name", name));
      text.appendChild(el("span", "ap-sep", "\u2013"));
      var total = apTotal(a.id);
      text.appendChild(el("span", "ap-amt" + (total < 0 ? " is-neg" : ""),
        (total < 0 ? "\u2212" : "") + "RM " + fmtNum(Math.abs(total))));
      card.appendChild(text);
      groups[kind].appendChild(card);
    });
  }

  /* ---------- Rekod terkini (income + expense, maksimum 50) ---------- */
  var HIST_MAX = 50;
  var histList = document.getElementById("histList");
  var histMonthSel = document.getElementById("histMonth");
  var histYearSel = document.getElementById("histYear");
  var histMonth = "all", histYear = "all";   // lalai: semua (tiada penapis)

  if (histMonthSel) {
    histMonthSel.appendChild(option("all", "Semua bulan"));
    MONTH_NAMES.forEach(function (name, i) {
      histMonthSel.appendChild(option(String(i + 1).padStart(2, "0"), name));
    });
    histMonthSel.addEventListener("change", function () { histMonth = histMonthSel.value; renderHistory(); });
  }
  if (histYearSel) {
    histYearSel.addEventListener("change", function () { histYear = histYearSel.value; renderHistory(); });
  }

  // Pilihan tahun: tahun yang ada dalam data sahaja
  function buildHistYears(all) {
    if (!histYearSel) return;
    var years = {};
    all.forEach(function (it) {
      var y = String(it.r.date).slice(0, 4);
      if (/^\d{4}$/.test(y)) years[y] = true;
    });
    if (histYear !== "all" && !years[histYear]) histYear = "all";
    histYearSel.textContent = "";
    histYearSel.appendChild(option("all", "Semua tahun"));
    Object.keys(years).sort().reverse().forEach(function (y) { histYearSel.appendChild(option(y, y)); });
    histYearSel.value = histYear;
  }

  /* ---------- Perbelanjaan ikut kategori (bar peratus), ikut penapis bulan & tahun ---------- */
  function renderSpending() {
    var section = document.getElementById("spending");
    if (!section) return;
    var totals = {}, total = 0;
    apExpense.forEach(function (r) {
      var d = String(r.date);
      if (histYear !== "all" && d.slice(0, 4) !== histYear) return;
      if (histMonth !== "all" && d.slice(5, 7) !== histMonth) return;
      var n = Number(r.amount || 0);
      totals[r.category] = (totals[r.category] || 0) + n;
      total += n;
    });
    section.hidden = !apExpense.length;
    var m = histMonth !== "all" ? MONTH_NAMES[Number(histMonth) - 1] : "";
    var y = histYear !== "all" ? histYear : "";
    document.getElementById("spendPeriod").textContent = (m + " " + y).trim() || "Semua rekod";
    document.getElementById("spendTotal").textContent = fmtMoney(total);
    var list = document.getElementById("spendList");
    list.textContent = "";
    Object.keys(totals).sort(function (a, b) { return totals[b] - totals[a]; }).forEach(function (cat) {
      var pct = total > 0 ? totals[cat] / total * 100 : 0;
      var item = el("li", "bd-item");
      item.appendChild(el("span", "bd-name", catLabel("expense", cat)));
      item.appendChild(el("span", "bd-amt", fmtMoney(totals[cat])));
      item.appendChild(el("span", "bd-pct", (pct < 1 ? "<1" : Math.round(pct)) + "%"));
      var bar = el("span", "bd-bar");
      var fill = el("i");
      fill.style.width = pct + "%";
      bar.appendChild(fill);
      item.appendChild(bar);
      list.appendChild(item);
    });
    if (!list.children.length) list.appendChild(el("li", "bd-item", "Tiada perbelanjaan."));
  }

  function renderHistory() {
    if (!histList) return;
    renderSpending();
    histList.textContent = "";

    var all = [];
    apIncome.forEach(function (r) { all.push({ type: "income", r: r }); });
    apExpense.forEach(function (r) { all.push({ type: "expense", r: r }); });
    apTransfer.forEach(function (r) { all.push({ type: "transfer", r: r }); });

    if (!all.length) {
      var box = el("div", "panel");
      box.appendChild(el("p", null, "Belum ada rekod. Tekan butang + untuk mula."));
      histList.appendChild(box);
      return;
    }

    // Tapis ikut bulan & tahun yang dipilih
    buildHistYears(all);
    all = all.filter(function (it) {
      var d = String(it.r.date);
      if (histYear !== "all" && d.slice(0, 4) !== histYear) return false;
      if (histMonth !== "all" && d.slice(5, 7) !== histMonth) return false;
      return true;
    });

    if (!all.length) {
      var box2 = el("div", "panel");
      var m = histMonth !== "all" ? MONTH_NAMES[Number(histMonth) - 1] : "";
      var label = m && histYear !== "all" ? m + " " + histYear : (m || (histYear !== "all" ? histYear : ""));
      box2.appendChild(el("p", null, "Tiada rekod" + (label ? " untuk " + label : "") + "."));
      histList.appendChild(box2);
      return;
    }

    // Terkini dahulu: ikut tarikh transaksi, kemudian masa rekod dibuat
    all.sort(function (a, b) {
      var da = String(a.r.date), db = String(b.r.date);
      if (da !== db) return da < db ? 1 : -1;
      var ta = String(a.r.timestamp), tb = String(b.r.timestamp);
      return ta === tb ? 0 : (ta < tb ? 1 : -1);
    });

    var accName = {};
    apList.forEach(function (a) { accName[a.id] = apCleanName(a.name); });

    var head = el("div", "records-head");
    head.setAttribute("aria-hidden", "true");
    ["Tarikh", "Kategori", "Note", "Amount"].forEach(function (t) {
      head.appendChild(el("span", null, t));
    });
    histList.appendChild(head);

    var list = el("div", "records");
    all.slice(0, HIST_MAX).forEach(function (it, i) {
      var r = it.r;
      var item = el("article", "record record--" + it.type);
      item.style.setProperty("--i", Math.min(i, 12));

      var dateTxt, catTxt;
      if (it.type === "transfer") {
        dateTxt = fmtDate(r.date);
        catTxt = "Transfer: " + (accName[r.from] || "?") + " \u2192 " + (accName[r.to] || "?");
      } else {
        dateTxt = fmtDate(r.date) + (r.account && accName[r.account] ? " \u00b7 " + accName[r.account] : "");
        catTxt = catLabel(it.type, r.category);
      }
      item.appendChild(el("span", "record-date", dateTxt));
      item.appendChild(el("span", "record-cat", catTxt));

      var note = String(r.note == null ? "" : r.note).replace(/^'(?=[=+\-@])/, "");
      item.appendChild(el("span", note ? "record-note" : "record-note is-empty", note || "\u2014"));

      item.appendChild(el("span", "record-amount",
        (it.type === "income" ? "+ " : it.type === "expense" ? "\u2212 " : "") + fmtMoney(r.amount)));
      list.appendChild(item);
    });
    histList.appendChild(list);

    if (all.length > HIST_MAX) {
      histList.appendChild(el("p", "records-note",
        "Menunjukkan " + HIST_MAX + " rekod terkini daripada " + all.length + "."));
    }
  }

  /* ---------- Rekod transaksi bagi satu akaun / platform ---------- */
  var apHist = document.getElementById("apHist");
  var apHistCur = null;

  var ACC_HIST_MAX = 50;

  function openAccHistory(acc) {
    if (!apHist) { if (apOpenMenu) apOpenMenu(acc); return; }
    apHistCur = acc;
    document.getElementById("apHistTitle").textContent = apCleanName(acc.name);

    var all = [];
    apIncome.forEach(function (r) { if (r.account === acc.id) all.push({ type: "income", r: r }); });
    apExpense.forEach(function (r) { if (r.account === acc.id) all.push({ type: "expense", r: r }); });
    apTransfer.forEach(function (r) { if (r.from === acc.id || r.to === acc.id) all.push({ type: "transfer", r: r }); });
    var nameOf = {};
    apList.forEach(function (x) { nameOf[x.id] = apCleanName(x.name); });
    all.sort(function (a, b) {
      var da = String(a.r.date), db = String(b.r.date);
      if (da !== db) return da < db ? 1 : -1;
      var ta = String(a.r.timestamp), tb = String(b.r.timestamp);
      return ta === tb ? 0 : (ta < tb ? 1 : -1);
    });

    document.getElementById("apHistSub").textContent =
      "Akaun " + apKindLabel(acc) + " \u00b7 " +
      (all.length > ACC_HIST_MAX ? ACC_HIST_MAX + " rekod terkini" : all.length + " rekod");

    var total = apTotal(acc.id);
    var totalEl = document.getElementById("apHistTotal");
    totalEl.textContent = "";
    totalEl.appendChild(el("span", null, "Baki"));
    totalEl.appendChild(el("strong", total < 0 ? "is-neg" : "",
      (total < 0 ? "\u2212" : "") + "RM " + fmtNum(Math.abs(total))));

    var box = document.getElementById("apHistList");
    box.textContent = "";
    if (!all.length) {
      var p = el("div", "panel");
      p.appendChild(el("p", null, "Belum ada transaksi untuk akaun ini."));
      box.appendChild(p);
    } else {
      var list = el("div", "records");
      all.slice(0, ACC_HIST_MAX).forEach(function (it, i) {
        var r = it.r;
        var item = el("article", "record record--" + it.type);
        item.style.setProperty("--i", Math.min(i, 12));
        var incoming = (it.type === "income") || (it.type === "transfer" && r.to === acc.id);
        var catTxt = it.type === "transfer"
          ? (incoming ? "Transfer masuk dari " + (nameOf[r.from] || "?") : "Transfer keluar ke " + (nameOf[r.to] || "?"))
          : catLabel(it.type, r.category);
        item.appendChild(el("span", "record-date", fmtDate(r.date)));
        item.appendChild(el("span", "record-cat", catTxt));
        var note = String(r.note == null ? "" : r.note).replace(/^'(?=[=+\-@])/, "");
        item.appendChild(el("span", note ? "record-note" : "record-note is-empty", note || "\u2014"));
        item.appendChild(el("span", "record-amount", (incoming ? "+ " : "\u2212 ") + fmtMoney(r.amount)));
        list.appendChild(item);
      });
      box.appendChild(list);
      if (all.length > ACC_HIST_MAX) {
        box.appendChild(el("p", "records-note",
          "Menunjukkan " + ACC_HIST_MAX + " rekod terkini daripada " + all.length + "."));
      }
    }
    apHist.querySelector(".modal-body").scrollTop = 0;
    apOpenDlg(apHist);
  }

  function closeAccHistory() {
    if (!apHist) return;
    if (typeof apHist.close === "function") apHist.close(); else apHist.removeAttribute("open");
  }

  if (apHist) {
    apHist.addEventListener("close", function () {
      if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("modal-open");
    });
    apHist.addEventListener("click", function (e) {
      if (e.target === apHist || e.target.closest("[data-ap-hist-close]")) { closeAccHistory(); return; }
      if (e.target.closest("#apHistEdit") && apHistCur) {
        var acc = apHistCur;
        closeAccHistory();
        if (apOpenMenu) apOpenMenu(acc);
      }
    });
  }

  function loadAccounts() {
    if (!SHEET_URL || !apGrid) return;
    fetch(SHEET_URL + (SHEET_URL.indexOf("?") === -1 ? "?" : "&") + "action=list&t=" + Date.now())
      .then(function (res) { return res.json(); })
      .then(function (out) {
        if (!out || !out.ok) return;
        apIncome = out.income || [];
        apExpense = out.expense || [];
        apTransfer = out.transfers || [];
        renderAccounts(out.accounts || []);
        renderHistory();
      })
      .catch(function () {
        // kad Tambah kekal; rekod terkini tunjuk mesej jika belum pernah dimuatkan
        if (histList && !histList.querySelector(".records")) {
          histList.textContent = "";
          var box = el("div", "panel");
          box.appendChild(el("p", null, "Gagal memuatkan rekod."));
          histList.appendChild(box);
        }
      });
  }

  if (apModal && apForm && apAddBtn) {
    var apSubmit = apForm.querySelector(".btn-submit");
    var apLogo = document.getElementById("apLogo");
    var apLogoClear = document.getElementById("apLogoClear");
    var apPrev = document.getElementById("apPrev");
    var apLogoData = "";

    function apShowErr(msg) { apErr.textContent = msg; apErr.hidden = false; }

    function setPreview(src) {
      apLogoData = src || "";
      apPrev.textContent = "";
      if (src) {
        var im = document.createElement("img");
        im.src = src;
        im.alt = "";
        apPrev.appendChild(im);
      } else {
        apPrev.textContent = "+";
      }
      apLogoClear.hidden = !src;
    }

    // Kecilkan logo (muat dalam petak, kekalkan nisbah) supaya muat dalam satu sel Google Sheet
    function shrink(img) {
      if (!img.width || !img.height) return "";
      var sizes = [96, 72, 56];
      for (var i = 0; i < sizes.length; i++) {
        var s = sizes[i];
        var cv = document.createElement("canvas");
        cv.width = cv.height = s;
        var scale = s / Math.max(img.width, img.height);
        var w = img.width * scale, h = img.height * scale;
        cv.getContext("2d").drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
        var url = cv.toDataURL("image/webp", 0.85);
        if (!/^data:image\/(png|jpeg|webp);base64,/.test(url)) continue;
        if (url.length <= 40000) return url;
      }
      return "";
    }

    apLogo.addEventListener("change", function () {
      var file = apLogo.files && apLogo.files[0];
      apLogo.value = "";
      if (!file) return;
      if (!/^image\//.test(file.type)) { apShowErr("Pilih fail gambar."); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var out = shrink(img);
          if (!out) { apShowErr("Gambar ini tidak boleh digunakan, cuba yang lain."); return; }
          apErr.hidden = true;
          setPreview(out);
        };
        img.onerror = function () { apShowErr("Gambar tidak dapat dibaca."); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    apLogoClear.addEventListener("click", function () { setPreview(""); });

    var apEditId = null;

    function openForm(acc) {
      apEditId = acc ? acc.id : null;
      apForm.reset();
      if (acc) {
        apForm.elements.name.value = apCleanName(acc.name);
        apForm.elements.kind.value = apKind(acc);
      }
      setPreview(acc && apValidLogo(acc.logo) ? acc.logo : "");
      document.getElementById("apModalTitle").textContent = acc ? "Edit" : "Tambah";
      document.getElementById("apModalSub").textContent = acc ? "Kemas kini maklumat." : "Akaun baharu.";
      apSubmit.textContent = acc ? "Simpan perubahan" : "Simpan";
      apErr.hidden = true;
      apOpenDlg(apModal);
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) apForm.elements.name.focus();
    }

    apAddBtn.addEventListener("click", function () { openForm(null); });

    function apClose() {
      if (typeof apModal.close === "function") apModal.close(); else apModal.removeAttribute("open");
      document.documentElement.classList.remove("modal-open");
    }
    apModal.addEventListener("close", function () { if (!apMenu || !apMenu.open) document.documentElement.classList.remove("modal-open"); });
    apModal.addEventListener("click", function (e) { if (e.target === apModal) apClose(); });
    Array.prototype.forEach.call(apModal.querySelectorAll("[data-ap-close]"), function (b) {
      b.addEventListener("click", apClose);
    });

    apForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = apForm.elements;
      var name = f.name.value.trim();
      if (!name) return;
      apSubmit.disabled = true;
      apSubmit.textContent = "Menyimpan...";
      var payload = { type: "account", kind: f.kind.value, name: name, logo: apLogoData };
      if (apEditId) { payload.action = "update"; payload.id = apEditId; }
      saveToSheet(payload).then(function () {
        apClose();
        showToast(apEditId ? "Dikemas kini" : "Disimpan");
        loadAccounts();
      }).catch(function (err) {
        apErr.textContent = "Gagal simpan: " + (err && err.message ? err.message : "cuba lagi");
        apErr.hidden = false;
      }).then(function () {
        apSubmit.disabled = false;
        apSubmit.textContent = apEditId ? "Simpan perubahan" : "Simpan";
      });
    });

    // Tekan kad -> pilihan Edit / Padam
    if (apMenu) {
      var mChoices = document.getElementById("apMenuChoices");
      var mConfirm = document.getElementById("apMenuConfirm");
      var mErr = document.getElementById("apMenuErr");
      var mCur = null;

      function closeMenu() {
        if (typeof apMenu.close === "function") apMenu.close(); else apMenu.removeAttribute("open");
        document.documentElement.classList.remove("modal-open");
      }

      apOpenMenu = function (acc) {
        mCur = acc;
        document.getElementById("apMenuTitle").textContent = apCleanName(acc.name);
        document.getElementById("apMenuSub").textContent = "Akaun " + apKindLabel(acc);
        mChoices.hidden = false;
        mConfirm.hidden = true;
        mErr.hidden = true;
        apOpenDlg(apMenu);
      };

      apMenu.addEventListener("close", function () {
        if (!apModal.open) document.documentElement.classList.remove("modal-open");
      });

      apMenu.addEventListener("click", function (e) {
        if (e.target === apMenu || e.target.closest("[data-ap-menu-close]")) { closeMenu(); return; }
        var b = e.target.closest("[data-ap-act]");
        if (!b || !mCur) return;
        var act = b.getAttribute("data-ap-act");

        if (act === "edit") {
          var acc = mCur;
          closeMenu();
          openForm(acc);
        } else if (act === "delete") {
          document.getElementById("apMenuText").textContent =
            "Padam \u201C" + apCleanName(mCur.name) + "\u201D? Tindakan ini tidak boleh dibatalkan.";
          mChoices.hidden = true;
          mConfirm.hidden = false;
        } else if (act === "cancel") {
          mConfirm.hidden = true;
          mChoices.hidden = false;
        } else if (act === "confirm") {
          b.disabled = true;
          mErr.hidden = true;
          saveToSheet({ type: "account", action: "delete", id: mCur.id }).then(function () {
            closeMenu();
            showToast("Dipadam");
            loadAccounts();
          }).catch(function (err) {
            mErr.textContent = "Gagal padam: " + (err && err.message ? err.message : "cuba lagi");
            mErr.hidden = false;
          }).then(function () { b.disabled = false; });
        }
      });
    }
  }

  /* ---------- Transfer antara akaun / platform ---------- */
  (function () {
    var dlg = document.getElementById("trModal");
    var form = document.getElementById("trForm");
    if (!dlg || !form) return;
    var selFrom = document.getElementById("trFrom");
    var selTo = document.getElementById("trTo");
    var errEl = document.getElementById("trErr");
    var submit = form.querySelector(".btn-submit");

    function showErr(msg) { errEl.textContent = msg; errEl.hidden = false; }

    function fillSelects() {
      [selFrom, selTo].forEach(function (sel) {
        sel.textContent = "";
        sel.appendChild(option("", sel === selFrom ? "Pilih akaun asal" : "Pilih akaun destinasi"));
        apList.forEach(function (a) {
          var total = apTotal(a.id);
          var kind = apKindLabel(a);
          sel.appendChild(option(a.id, apCleanName(a.name) + " (" + kind + ") \u2013 " +
            (total < 0 ? "\u2212" : "") + "RM " + fmtNum(Math.abs(total))));
        });
      });
    }

    // Akaun yang sama tidak boleh dipilih di kedua-dua belah
    function syncOptions() {
      Array.prototype.forEach.call(selFrom.options, function (o) { o.disabled = !!o.value && o.value === selTo.value; });
      Array.prototype.forEach.call(selTo.options, function (o) { o.disabled = !!o.value && o.value === selFrom.value; });
    }

    function open() {
      if (apList.length < 2) {
        showToast("Perlu sekurang-kurangnya 2 akaun / platform untuk transfer", true);
        return;
      }
      fillSelects();
      form.reset();
      form.elements.date.value = todayISO();
      errEl.hidden = true;
      syncOptions();
      apOpenDlg(dlg);
    }

    function close() {
      if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open");
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-action="transfer"]'), function (b) {
      b.addEventListener("click", open);
    });

    selFrom.addEventListener("change", syncOptions);
    selTo.addEventListener("change", syncOptions);

    dlg.addEventListener("close", function () {
      if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("modal-open");
    });
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg || e.target.closest("[data-tr-close]")) close();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (form.dataset.busy === "1") return;
      errEl.hidden = true;

      var f = form.elements;
      var amount = parseFloat(f.amount.value);
      if (!f.from.value || !f.to.value) { showErr("Sila pilih kedua-dua akaun."); return; }
      if (f.from.value === f.to.value) { showErr("Akaun asal dan destinasi mesti berbeza."); return; }
      if (!(amount > 0) || !f.date.value) return;
      if (!SHEET_URL) { showErr("URL Google Sheet belum diset dalam script.js"); return; }

      form.dataset.busy = "1";
      submit.disabled = true;
      submit.textContent = "Memindahkan...";
      saveToSheet({
        type: "transfer",
        date: f.date.value,
        from: f.from.value,
        to: f.to.value,
        amount: Math.round(amount * 100) / 100,
        note: f.note.value.trim()
      }).then(function () {
        close();
        showToast("Transfer berjaya");
        loadAccounts();
      }).catch(function (err) {
        showErr("Gagal transfer: " + (err && err.message ? err.message : "cuba lagi"));
      }).then(function () {
        form.dataset.busy = "0";
        submit.disabled = false;
        submit.textContent = "Transfer";
      });
    });
  })();

  /* ---------- Mula ---------- */
  document.title = "Money Tracker";
  overview.load();
  loadAccounts();
})();
