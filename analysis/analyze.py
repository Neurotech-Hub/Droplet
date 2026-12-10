"""Analyze Droplet (syringe pump) vs. solenoid dispensing data.

Reads the raw CSVs in ../data, applies the full-run length correction,
converts tubing length to volume, computes summary statistics, and writes
../docs/data/results.js for the GitHub Pages site.

Usage:
    python analysis/analyze.py
"""

import json
import math
from datetime import date
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ARCHIVE_DIR = ROOT / "archive"
OUT_FILE = ROOT / "docs" / "data" / "results.js"

SEED = 20261210
N_BOOT = 10_000

TUBE_ID_MM = 1.0
UL_PER_MM = math.pi * (TUBE_ID_MM / 2) ** 2  # 1 mm^3 == 1 uL

# Droplet drive train
DROPLET_STEPS = 48
MICROSTEPS = 64
FULL_STEPS_PER_REV = 200
LEAD_MM = 2.0
BARREL_ID_50ML_MM = 28.85
BARREL_ID_10ML_MM = 16.06

# Plastic-syringe pilot: 60 mL disposable syringe, read in a capillary
PLASTIC_UL_PER_MM = 2.0
STICK_SLIP_Z = 1.5


def read_run(path):
    """Return (segments, reference_total) from a measurement CSV.

    Blank rows split the run into segments; the last non-blank row is the
    measured total length of the whole run.
    """
    lines = [ln.strip().lstrip("\ufeff") for ln in path.read_text(encoding="utf-8").splitlines()]
    while lines and not lines[-1]:
        lines.pop()
    total = float(lines[-1])
    segments, current = [], []
    for ln in lines[:-1]:
        if ln:
            current.append(float(ln))
        elif current:
            segments.append(current)
            current = []
    if current:
        segments.append(current)
    return segments, total


def cv(x):
    return float(np.std(x, ddof=1) / np.mean(x))


def bootstrap_ci(x, rng):
    x = np.asarray(x)
    idx = rng.integers(0, len(x), size=(N_BOOT, len(x)))
    samples = x[idx]
    means = samples.mean(axis=1)
    cvs = samples.std(axis=1, ddof=1) / means
    return {
        "mean_ci": [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))],
        "cv_ci": [float(np.percentile(cvs, 2.5)), float(np.percentile(cvs, 97.5))],
    }


def linear_fit(y):
    x = np.arange(1, len(y) + 1)
    slope, intercept = np.polyfit(x, y, 1)
    fitted = slope * x + intercept
    resid = np.asarray(y) - fitted
    ss_res = float(np.sum(resid**2))
    ss_tot = float(np.sum((np.asarray(y) - np.mean(y)) ** 2))
    return {
        "slope": float(slope),
        "intercept": float(intercept),
        "r2": 1 - ss_res / ss_tot if ss_tot > 0 else 0.0,
        "detrended_sd": float(np.std(resid, ddof=2)),
        "detrended_cv": float(np.std(resid, ddof=2) / np.mean(y)),
    }


def lag1_autocorr(y):
    y = np.asarray(y) - np.mean(y)
    return float(np.sum(y[:-1] * y[1:]) / np.sum(y**2))


def phase_analysis(y, periods, rng, n_perm=N_BOOT):
    """Group trials by index modulo each period; permutation test on the F statistic.

    Exploratory: a dispense that is not a whole number of full steps lands on a
    different microstep phase each trial, so phase-dependent microstep error
    would appear as structure at these periods.
    """
    y = np.asarray(y)
    grand = y.mean()

    def f_stat(z, p):
        groups = [z[i::p] for i in range(p)]
        ssb = sum(len(g) * (g.mean() - grand) ** 2 for g in groups)
        ssw = sum(((g - g.mean()) ** 2).sum() for g in groups)
        return (ssb / (p - 1)) / (ssw / (len(z) - p)), ssb / (ssb + ssw)

    out = []
    for p in periods:
        f_obs, eta2 = f_stat(y, p)
        null = np.array([f_stat(rng.permutation(y), p)[0] for _ in range(n_perm)])
        out.append({
            "period": p,
            "group_means": [float(y[i::p].mean()) for i in range(p)],
            "group_n": [int(len(y[i::p])) for i in range(p)],
            "F": float(f_obs),
            "eta2": float(eta2),
            "p_perm": float((np.sum(null >= f_obs) + 1) / (n_perm + 1)),
        })
    return out


def summarize(ul, rng):
    ul = np.asarray(ul)
    out = {
        "n": int(len(ul)),
        "mean": float(ul.mean()),
        "sd": float(ul.std(ddof=1)),
        "cv": cv(ul),
        "min": float(ul.min()),
        "max": float(ul.max()),
        "median": float(np.median(ul)),
        "lag1_autocorr": lag1_autocorr(ul),
        "trend": linear_fit(ul),
    }
    out.update(bootstrap_ci(ul, rng))
    return out


def process(name, path, rng):
    segments, total = read_run(path)
    raw_mm = [v for seg in segments for v in seg]
    k = total / sum(raw_mm)
    run = {
        "name": name,
        "file": f"data/{path.name}",
        "reference_total_mm": total,
        "sum_raw_mm": float(sum(raw_mm)),
        "correction_factor": float(k),
        "segment_lengths": [len(s) for s in segments],
        "raw_mm": raw_mm,
        "corrected_mm": [v * k for v in raw_mm],
        "raw_ul": [v * UL_PER_MM for v in raw_mm],
        "corrected_ul": [v * k * UL_PER_MM for v in raw_mm],
    }
    run["stats_raw"] = summarize(run["raw_ul"], rng)
    run["stats"] = summarize(run["corrected_ul"], rng)
    if len(segments) > 1:
        run["segments"] = []
        start = 0
        for seg in segments:
            seg_ul = run["corrected_ul"][start : start + len(seg)]
            run["segments"].append({"start_index": start, **summarize(seg_ul, rng)})
            start += len(seg)
    return run


def process_plastic(path, rng):
    """Plastic-syringe pilot: no run total was recorded, so values are uncorrected.

    A stick-slip pair is a trial more than STICK_SLIP_Z SD above the mean
    followed immediately by one more than STICK_SLIP_Z SD below it.
    """
    lines = [ln.strip().lstrip("\ufeff") for ln in path.read_text(encoding="utf-8").splitlines()]
    mm = [float(ln) for ln in lines if ln]
    ul = np.array(mm) * PLASTIC_UL_PER_MM
    z = (ul - ul.mean()) / ul.std(ddof=1)
    pairs = [
        {"trial": i + 1, "first_ul": float(ul[i]), "next_ul": float(ul[i + 1]),
         "pair_mean_ul": float((ul[i] + ul[i + 1]) / 2)}
        for i in range(len(ul) - 1)
        if z[i] > STICK_SLIP_Z and z[i + 1] < -STICK_SLIP_Z
    ]
    return {
        "file": f"archive/{path.name}",
        "ul_per_mm": PLASTIC_UL_PER_MM,
        "stick_slip_z": STICK_SLIP_Z,
        "ul": ul.tolist(),
        "stats": summarize(ul, rng),
        "pairs": pairs,
    }


def main():
    rng = np.random.default_rng(SEED)
    droplet = process("Droplet syringe pump (48 microsteps)", DATA_DIR / "Droplet_48steps.csv", rng)
    solenoid = process("Solenoid valve (20 ms)", DATA_DIR / "Solenoid_20ms.csv", rng)

    seg_a, seg_b = solenoid["segments"]
    fa, fb = seg_a["trend"], seg_b["trend"]
    ul_c = solenoid["corrected_ul"]
    n_a = seg_a["n"]
    solenoid["refill"] = {
        "reservoir_before_ml": 25,
        "reservoir_after_ml": 50,
        "last_before_ul": ul_c[n_a - 1],
        "first_after_ul": ul_c[n_a],
        "fit_end_before_ul": fa["slope"] * n_a + fa["intercept"],
        "fit_start_after_ul": fb["slope"] * 1 + fb["intercept"],
    }

    area_50 = math.pi * (BARREL_ID_50ML_MM / 2) ** 2
    area_10 = math.pi * (BARREL_ID_10ML_MM / 2) ** 2
    usteps_per_rev = FULL_STEPS_PER_REV * MICROSTEPS
    travel_mm = DROPLET_STEPS / usteps_per_rev * LEAD_MM
    nominal_ul = travel_mm * area_50
    droplet["nominal"] = {
        "steps": DROPLET_STEPS,
        "microsteps": MICROSTEPS,
        "full_steps_per_rev": FULL_STEPS_PER_REV,
        "lead_mm": LEAD_MM,
        "travel_mm": travel_mm,
        "nominal_ul": nominal_ul,
        "accuracy": droplet["stats"]["mean"] / nominal_ul,
        "full_steps_per_dispense": DROPLET_STEPS / MICROSTEPS,
    }
    droplet["phase"] = phase_analysis(droplet["corrected_ul"], [2, 4, 8, 16], rng)
    plastic = process_plastic(ARCHIVE_DIR / "Plastic_60mL_syringe.csv", rng)

    results = {
        "generated": date.today().isoformat(),
        "seed": SEED,
        "n_boot": N_BOOT,
        "tube_id_mm": TUBE_ID_MM,
        "ul_per_mm": UL_PER_MM,
        "mechanics": {
            "barrel_id_50ml_mm": BARREL_ID_50ML_MM,
            "barrel_id_10ml_mm": BARREL_ID_10ML_MM,
            "area_50ml_mm2": area_50,
            "area_10ml_mm2": area_10,
            "area_ratio_10_to_50": area_10 / area_50,
            "lead_mm": LEAD_MM,
            "usteps_per_rev": usteps_per_rev,
            "ul_per_ustep_50ml": LEAD_MM / usteps_per_rev * area_50,
            "ul_per_ustep_10ml": LEAD_MM / usteps_per_rev * area_10,
        },
        "droplet": droplet,
        "solenoid": solenoid,
        "plastic": plastic,
    }

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUT_FILE.write_text(
        "// Generated by analysis/analyze.py -- do not edit by hand.\n"
        f"window.RESULTS = {json.dumps(results, indent=1)};\n",
        encoding="utf-8",
    )

    for run in (droplet, solenoid):
        s = run["stats"]
        print(
            f"{run['name']}: n={s['n']} k={run['correction_factor']:.4f} "
            f"mean={s['mean']:.3f} uL sd={s['sd']:.3f} cv={100 * s['cv']:.1f}% "
            f"[{100 * s['cv_ci'][0]:.1f}, {100 * s['cv_ci'][1]:.1f}] "
            f"slope={s['trend']['slope']:.4f} uL/trial lag1={s['lag1_autocorr']:.2f}"
        )
    for i, seg in enumerate(solenoid["segments"]):
        t = seg["trend"]
        print(
            f"  solenoid seg {'AB'[i]}: n={seg['n']} mean={seg['mean']:.3f} cv={100 * seg['cv']:.1f}% "
            f"slope={t['slope']:.3f} uL/trial r2={t['r2']:.2f} detrended cv={100 * t['detrended_cv']:.1f}%"
        )
    print(f"  refill: {json.dumps(solenoid['refill'])}")
    print(f"Droplet nominal {nominal_ul:.3f} uL, accuracy {100 * droplet['nominal']['accuracy']:.1f}%")
    for ph in droplet["phase"]:
        print(f"  phase period {ph['period']:>2}: eta2={ph['eta2']:.2f} p_perm={ph['p_perm']:.4f}")
    ps = plastic["stats"]
    print(
        f"Plastic 60 mL pilot: n={ps['n']} mean={ps['mean']:.2f} uL sd={ps['sd']:.2f} cv={100 * ps['cv']:.1f}%"
    )
    for p in plastic["pairs"]:
        print(f"  pair {p['trial']}-{p['trial'] + 1}: {p['first_ul']:.2f} -> {p['next_ul']:.2f} (mean {p['pair_mean_ul']:.2f})")
    print(f"Wrote {OUT_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
