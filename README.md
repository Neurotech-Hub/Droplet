# Droplet vs. solenoid reward delivery

Bench comparison of **Droplet**, the Neurotech Hub stepper-driven glass-syringe pump, against a gravity-fed solenoid valve for rodent water reward delivery. Each dispense was measured as a liquid column in 1 mm ID tubing. The interactive methods note lives on GitHub Pages: **[neurotech-hub.github.io/Droplet](https://neurotech-hub.github.io/Droplet/)**, built from [`docs/`](docs/index.html).

| | Droplet (48 microsteps) | Solenoid (20 ms) |
|---|---|---|
| Trials | 40 | 53 (31 + 22 after refill) |
| Mean | 4.52 µL | 6.12 µL |
| CV | 14.3% | 46.0% |
| Drift | none | -0.34 µL/trial (first fill) |

The site also includes a literature comparison and the expected result of moving Droplet from the 28.85 mm barrel to a 10 mL (16.06 mm) glass barrel at the same reward volume.

## Layout

```
data/        raw measurements (mm of 1 mm ID tubing; last row = measured run total)
analysis/    analyze.py -> docs/data/results.js
docs/        GitHub Pages site (static HTML + Plotly.js, no build step)
hardware/    mechanical BOM (CAD: https://a360.co/4k8qCy1)
notes/       literature notes
archive/     pilot report with the earlier, larger-ID tubing (not used);
             Plastic_60mL_syringe.csv: 60 mL plastic syringe pilot, mm in a 2 µL/mm capillary
```

## Regenerating results

```bash
python3 -m pip install -r analysis/requirements.txt
python3 analysis/analyze.py
```

This rewrites `docs/data/results.js`. All numbers on the site are read from that file.

## Previewing the site

```bash
python3 -m http.server --directory docs 8000
# open http://localhost:8000
```

Opening `docs/index.html` directly from disk also works, since the data loads as a script rather than through `fetch`.

## Publishing on GitHub Pages

Push the repo to GitHub, then go to **Settings → Pages → Build and deployment**, choose *Deploy from a branch*, and select branch `main` with folder `/docs`. `docs/.nojekyll` disables Jekyll processing.

## Data notes

- `data/Droplet_48steps.csv`: 48 microsteps at 1/64 on a 2 mm-lead screw, run with the [SyringePump](https://github.com/Neurotech-Hub/StepScreen-Arduino/tree/main/examples/SyringePump) firmware.
- `data/Solenoid_20ms.csv`: 20 ms pulses from [ExtLedPulse](https://github.com/Neurotech-Hub/StepScreen-Arduino/tree/main/examples/ExtLedPulse). The blank row marks the hanging-syringe reservoir refill from 25 mL to 50 mL.
- The last row of each file is the measured total length of the run. Per-trial values are scaled proportionally so they sum to it.
