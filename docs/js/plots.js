/* Results figures and data-bound text. Requires window.RESULTS and Plotly. */
(function () {
  "use strict";

  const R = window.RESULTS;
  const COLORS = { droplet: "#1f6fb2", solenoid: "#d9622b", solenoidB: "#8c3a12", grid: "#e6e9ed" };
  const PLOT_CONFIG = { responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"] };
  const BASE_LAYOUT = {
    font: { family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", size: 13 },
    margin: { l: 60, r: 20, t: 30, b: 50 },
    paper_bgcolor: "#fff",
    plot_bgcolor: "#fff",
    legend: { orientation: "h", y: 1.12, x: 0 },
    hovermode: "closest",
  };

  const FORMATS = {
    f2: (v) => v.toFixed(2),
    f3: (v) => v.toFixed(3),
    f4: (v) => v.toFixed(4),
    ul2: (v) => `${v.toFixed(2)} µL`,
    ul3: (v) => `${v.toFixed(3)} µL`,
    pct: (v) => `${(100 * v).toFixed(1)}%`,
    pct0: (v) => `${(100 * v).toFixed(0)}%`,
    pct1: (v) => `${(100 * v).toFixed(1)}%`,
    pctci: (v) => `${(100 * v[0]).toFixed(1)}–${(100 * v[1]).toFixed(1)}%`,
  };

  function lookup(path) {
    return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), R);
  }

  function bindText() {
    document.querySelectorAll("[data-r]").forEach((el) => {
      const v = lookup(el.dataset.r);
      if (v === undefined) {
        el.textContent = "?";
        return;
      }
      const fmt = FORMATS[el.dataset.f];
      el.textContent = fmt ? fmt(v) : String(v);
    });
  }

  function range1(n, start = 1) {
    return Array.from({ length: n }, (_, i) => i + start);
  }

  function mode() {
    return document.querySelector('input[name="valmode"]:checked').value;
  }

  function values(run) {
    return mode() === "raw" ? run.raw_ul : run.corrected_ul;
  }

  function linFit(y) {
    const n = y.length;
    const x = range1(n);
    const mx = x.reduce((a, b) => a + b, 0) / n;
    const my = y.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += (x[i] - mx) * (y[i] - my);
      sxx += (x[i] - mx) ** 2;
    }
    const slope = sxy / sxx;
    return { slope, intercept: my - slope * mx };
  }

  function drawTrials() {
    const d = R.droplet;
    const s = R.solenoid;
    const dv = values(d);
    const sv = values(s);
    const nA = s.segment_lengths[0];
    const traces = [
      {
        x: range1(dv.length), y: dv, name: "Droplet (48 µsteps)", mode: "lines+markers",
        line: { color: COLORS.droplet, width: 1 }, marker: { size: 6 },
        hovertemplate: "Droplet trial %{x}<br>%{y:.2f} µL<extra></extra>",
      },
      {
        x: range1(sv.length), y: sv, name: "Solenoid (20 ms)", mode: "lines+markers",
        line: { color: COLORS.solenoid, width: 1 }, marker: { size: 6 },
        hovertemplate: "Solenoid trial %{x}<br>%{y:.2f} µL<extra></extra>",
        connectgaps: false,
      },
    ];
    // Break the solenoid line across the refill.
    traces[1].x = [...range1(nA), nA + 0.5, ...range1(sv.length - nA, nA + 1)];
    traces[1].y = [...sv.slice(0, nA), null, ...sv.slice(nA)];

    if (document.getElementById("show-fits").checked) {
      [[0, nA], [nA, sv.length]].forEach(([a, b], i) => {
        const seg = sv.slice(a, b);
        const f = linFit(seg);
        traces.push({
          x: [a + 1, b], y: [f.slope * 1 + f.intercept, f.slope * seg.length + f.intercept],
          mode: "lines", line: { color: COLORS.solenoid, dash: "dash", width: 2 },
          name: `Solenoid fit ${"AB"[i]} (${f.slope.toFixed(2)} µL/trial)`, hoverinfo: "name",
        });
      });
    }

    const layout = Object.assign({}, BASE_LAYOUT, {
      xaxis: { title: "Trial", gridcolor: COLORS.grid, zeroline: false },
      yaxis: { title: "Volume (µL)", gridcolor: COLORS.grid, rangemode: "tozero" },
      shapes: [
        { type: "line", x0: nA + 0.5, x1: nA + 0.5, yref: "paper", y0: 0, y1: 1, line: { color: "#555", dash: "dash", width: 1 } },
        { type: "line", xref: "paper", x0: 0, x1: 1, y0: d.nominal.nominal_ul, y1: d.nominal.nominal_ul, line: { color: COLORS.droplet, dash: "dot", width: 1.5 } },
      ],
      annotations: [
        { x: nA + 0.5, yref: "paper", y: 1, text: "refill 25→50 mL", showarrow: false, xanchor: "left", yanchor: "top", font: { size: 11, color: "#555" } },
        { xref: "paper", x: 1, y: d.nominal.nominal_ul, text: `Droplet nominal ${d.nominal.nominal_ul.toFixed(2)} µL`, showarrow: false, xanchor: "right", yanchor: "bottom", font: { size: 11, color: COLORS.droplet } },
      ],
    });
    Plotly.react("plot-trials", traces, layout, PLOT_CONFIG);
  }

  function drawDist() {
    const d = R.droplet;
    const s = R.solenoid;
    const sv = values(s);
    const nA = s.segment_lengths[0];
    const groups = [
      { name: "Droplet", y: values(d), color: COLORS.droplet },
      { name: "Solenoid A (25 mL)", y: sv.slice(0, nA), color: COLORS.solenoid },
      { name: "Solenoid B (50 mL)", y: sv.slice(nA), color: COLORS.solenoidB },
    ];
    const traces = groups.map((g) => ({
      type: "violin", y: g.y, name: g.name, box: { visible: true }, meanline: { visible: true },
      points: "all", jitter: 0.4, pointpos: 0, line: { color: g.color }, fillcolor: g.color + "33",
      marker: { size: 5, color: g.color }, spanmode: "hard",
      hovertemplate: "%{y:.2f} µL<extra>" + g.name + "</extra>",
    }));
    const layout = Object.assign({}, BASE_LAYOUT, {
      showlegend: false,
      yaxis: { title: "Volume (µL)", gridcolor: COLORS.grid, rangemode: "tozero" },
    });
    Plotly.react("plot-dist", traces, layout, PLOT_CONFIG);
  }

  function fillStatsTable() {
    const rows = [
      ["Droplet (48 µsteps)", R.droplet.stats],
      ["Solenoid, all", R.solenoid.stats],
      ["Solenoid A (25 mL fill)", R.solenoid.segments[0]],
      ["Solenoid B (refilled to 50 mL)", R.solenoid.segments[1]],
    ];
    const tbody = document.querySelector("#stats-table tbody");
    tbody.innerHTML = rows.map(([name, st]) => `
      <tr>
        <td>${name}</td>
        <td class="num">${st.n}</td>
        <td class="num">${st.mean.toFixed(2)}</td>
        <td class="num">${st.sd.toFixed(2)}</td>
        <td class="num">${FORMATS.pct(st.cv)} [${FORMATS.pctci(st.cv_ci)}]</td>
        <td class="num">${st.min.toFixed(2)}–${st.max.toFixed(2)}</td>
        <td class="num">${st.trend.slope.toFixed(3)}</td>
        <td class="num">${FORMATS.pct(st.trend.detrended_cv)}</td>
        <td class="num">${st.lag1_autocorr.toFixed(2)}</td>
      </tr>`).join("");
  }

  function drawPhase() {
    const idx = Number(document.getElementById("phase-period").value);
    const ph = R.droplet.phase[idx];
    const P = ph.period;
    const y = values(R.droplet);
    const xs = y.map((_, i) => i % P);
    const means = range1(P, 0).map((g) => {
      const members = y.filter((_, i) => i % P === g);
      return members.reduce((a, b) => a + b, 0) / members.length;
    });
    const traces = [
      {
        type: "bar", x: range1(P, 0), y: means, name: "group mean",
        marker: { color: COLORS.droplet + "55", line: { color: COLORS.droplet, width: 1 } },
        hovertemplate: "phase %{x}<br>mean %{y:.2f} µL<extra></extra>",
      },
      {
        type: "scatter", mode: "markers", x: xs.map((x, i) => x + ((i * 0.618) % 1 - 0.5) * 0.3), y,
        name: "trial", marker: { color: COLORS.droplet, size: 6 },
        text: y.map((_, i) => `trial ${i + 1}`),
        hovertemplate: "%{text}<br>%{y:.2f} µL<extra></extra>",
      },
    ];
    const layout = Object.assign({}, BASE_LAYOUT, {
      xaxis: { title: `Trial index mod ${P}`, dtick: 1, gridcolor: COLORS.grid },
      yaxis: { title: "Volume (µL)", gridcolor: COLORS.grid, range: [0, Math.max(...y) * 1.1] },
      bargap: 0.35,
    });
    Plotly.react("plot-phase", traces, layout, PLOT_CONFIG);
    document.getElementById("phase-stats").textContent =
      `P=${P}: η²=${ph.eta2.toFixed(2)}, F=${ph.F.toFixed(2)}, permutation p=${ph.p_perm.toFixed(3)}`;
  }

  function drawPlastic() {
    const p = R.plastic;
    const y = p.ul;
    const x = range1(y.length);
    const pairX = p.pairs.flatMap((q) => [q.trial, q.trial + 1, null]);
    const pairY = p.pairs.flatMap((q) => [q.first_ul, q.next_ul, null]);
    const traces = [
      {
        x, y, name: "60 mL plastic", mode: "lines+markers",
        line: { color: "#888", width: 1 }, marker: { size: 6, color: "#888" },
        hovertemplate: "trial %{x}<br>%{y:.2f} µL<extra></extra>",
      },
      {
        x: pairX, y: pairY, name: "stick-slip pair", mode: "lines+markers",
        line: { color: COLORS.solenoid, width: 2.5 }, marker: { size: 9, color: COLORS.solenoid },
        hovertemplate: "trial %{x}<br>%{y:.2f} µL<extra>pair</extra>",
      },
    ];
    const layout = Object.assign({}, BASE_LAYOUT, {
      xaxis: { title: "Trial", gridcolor: COLORS.grid, zeroline: false },
      yaxis: { title: "Volume (µL)", gridcolor: COLORS.grid, rangemode: "tozero" },
      shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: p.stats.mean, y1: p.stats.mean, line: { color: "#555", dash: "dash", width: 1 } }],
    });
    Plotly.react("plot-plastic", traces, layout, PLOT_CONFIG);
  }

  function fillPlasticTable() {
    document.querySelector("#plastic-table tbody").innerHTML = R.plastic.pairs.map((q) => `
      <tr>
        <td>${q.trial}–${q.trial + 1}</td>
        <td class="num">${q.first_ul.toFixed(2)}</td>
        <td class="num">${q.next_ul.toFixed(2)}</td>
        <td class="num">${q.pair_mean_ul.toFixed(2)}</td>
      </tr>`).join("");
  }

  function drawAll() {
    drawTrials();
    drawDist();
    drawPhase();
  }

  bindText();
  fillStatsTable();
  fillPlasticTable();
  drawAll();
  // Plotly cannot size a plot inside a closed <details>.
  document.getElementById("plastic-fold").addEventListener("toggle", (e) => {
    if (e.target.open) drawPlastic();
  });
  document.querySelectorAll('input[name="valmode"]').forEach((el) => el.addEventListener("change", drawAll));
  document.getElementById("show-fits").addEventListener("change", drawTrials);
  document.getElementById("phase-period").addEventListener("change", drawPhase);

  const segA = R.solenoid.segments[0];
  document.getElementById("segA-ul").textContent = (segA.mean * segA.n).toFixed(0);
  document.getElementById("segA-mm").textContent = (segA.mean * segA.n / R.ul_per_mm).toFixed(0);
})();
