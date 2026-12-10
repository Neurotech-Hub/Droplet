/* Expected effect of a 10 mL barrel at the same delivered volume. Requires window.RESULTS and Plotly. */
(function () {
  "use strict";

  const R = window.RESULTS;
  const M = R.mechanics;
  const D = R.droplet;
  const BASE_STEPS = D.nominal.steps;
  const COLORS = { current: "#1f6fb2", tenMl: "#9b3fb5", grid: "#e6e9ed" };

  // A fixed plunger displacement error costs volume in proportion to barrel area.
  const ratio = M.area_ratio_10_to_50;
  const steps10 = Math.round(BASE_STEPS / ratio);
  const current = { mean: D.stats.mean, sd: D.stats.sd };
  const tenMl = { mean: current.mean * (steps10 * ratio) / BASE_STEPS, sd: current.sd * ratio };
  current.cv = current.sd / current.mean;
  tenMl.cv = tenMl.sd / tenMl.mean;

  const pct = (v) => `${(100 * v).toFixed(1)}%`;
  const rows = [
    ["Barrel inner diameter", "28.77 mm", "16.06 mm"],
    ["Volume per microstep", `${M.ul_per_ustep_50ml.toFixed(3)} µL`, `${M.ul_per_ustep_10ml.toFixed(3)} µL`],
    ["Microsteps per reward", `${BASE_STEPS}`, `${steps10}`],
    ["Mean reward", `${current.mean.toFixed(2)} µL`, `${tenMl.mean.toFixed(2)} µL`],
    ["SD", `${current.sd.toFixed(2)} µL`, `${tenMl.sd.toFixed(2)} µL`],
    ["CV", `<b>${pct(current.cv)}</b>`, `<b>${pct(tenMl.cv)}</b>`],
    ["Rewards per fill", `~${Math.round(50000 / current.mean).toLocaleString()}`, `~${Math.round(10000 / tenMl.mean).toLocaleString()}`],
  ];
  document.querySelector("#sim-table tbody").innerHTML = rows
    .map(([k, a, b]) => `<tr><td>${k}</td><td class="num">${a}</td><td class="num">${b}</td></tr>`)
    .join("");

  function normalCurve(p, xs) {
    return xs.map((x) => Math.exp(-0.5 * ((x - p.mean) / p.sd) ** 2) / (p.sd * Math.sqrt(2 * Math.PI)));
  }

  const xs = [];
  for (let x = 0; x <= 9; x += 0.02) xs.push(x);
  const traces = [
    {
      x: xs, y: normalCurve(current, xs), mode: "lines", name: `Current 28.77 mm (CV ${pct(current.cv)})`,
      line: { color: COLORS.current, width: 2 }, fill: "tozeroy", fillcolor: COLORS.current + "22", hoverinfo: "skip",
    },
    {
      x: xs, y: normalCurve(tenMl, xs), mode: "lines", name: `10 mL 16.06 mm, expected (CV ${pct(tenMl.cv)})`,
      line: { color: COLORS.tenMl, width: 2 }, fill: "tozeroy", fillcolor: COLORS.tenMl + "22", hoverinfo: "skip",
    },
    {
      x: D.corrected_ul, y: D.corrected_ul.map(() => 0), mode: "markers", name: "Measured trials",
      marker: { symbol: "line-ns-open", size: 14, color: COLORS.current },
      hovertemplate: "%{x:.2f} µL<extra>measured</extra>",
    },
  ];
  Plotly.react("plot-sim", traces, {
    font: { family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", size: 13 },
    margin: { l: 60, r: 20, t: 30, b: 50 },
    paper_bgcolor: "#fff",
    plot_bgcolor: "#fff",
    legend: { orientation: "h", y: 1.12, x: 0 },
    xaxis: { title: "Volume per reward (µL)", gridcolor: COLORS.grid, range: [2, 8] },
    yaxis: { title: "Density", gridcolor: COLORS.grid, rangemode: "tozero" },
  }, { responsive: true, displaylogo: false });

  document.getElementById("sim-steps10").textContent = steps10;
  document.getElementById("abs-cv10").textContent = pct(tenMl.cv);
})();
