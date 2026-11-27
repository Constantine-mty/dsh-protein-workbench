# dsh-protein-workbench

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A **protein structure workbench** panel for DeepSeek Harness: one left-rail entry opens a standalone panel
that renders protein structures in 3D, with chain interfaces, residue search and distance measurement.

中文 | **[English](README.en.md)** · Repo: https://github.com/Constantine-mty/dsh-protein-workbench

> One left-rail entry opens a panel with six bundled RCSB PDB entries, a WebGL renderer with
> figure-quality ribbons, sticks and spheres, residue picking, chain interfaces and an information
> sidebar. Everything runs locally: no network request, no session-log access.
>
> Full guide (Chinese): [`docs/GUIDE.md`](docs/GUIDE.md).

## Features

| Area | What it does |
|---|---|
| Library | Six bundled PDB entries (including the 7-chain 1BMF) plus import of local PDB text; shows resolution, chains and residue count |
| 3D view | Cartoon, backbone, ball-and-stick and space-filling; rounded ribbons and tube loops; ligands and coordination bonds drawn as cylinders. The whole structure is framed automatically on open and on resize (real projected bounds, ~80% fill; manual zoom/pan stops the auto-fit; **Fit**/**Reset** restore it). Drag to rotate, right-drag or Shift-drag to pan, wheel to zoom, double-click or Reset to recentre |
| Styles | Three: **Modern** (default) white canvas with the teal/rose/blue/navy palette sampled from the RFdiffusion3 figure; **Paper** warm white canvas with the IPD paper palette; **Classic** theme-aware canvas with Okabe–Ito. The choice is remembered |
| Colouring | Chain (default, first in the list), secondary structure, element (CPK/Jmol), residue index, B-factor; waters and ligands always use element colours |
| Hover | The residue under the cursor changes colour (deepened on light canvases, lightened on dark ones) and gets a ring cursor with a `A 175 HIS` label; leaving clears it |
| Ask | "Ask the agent" fills a new-session draft with the workspace state (selected residue, 4 Å contacts, focused interface, measurement, hidden chains, display settings); the residue card's "Ask about this site" scopes it to one residue |
| Waters | Crystal waters ship with the structures and are hidden by default; the Water toggle shows them as small blue beads (these entries model oxygen only, and the panel says so) |
| Chains | The chain bar shows/hides chains; hidden chains leave picking and interface detection |
| Interfaces | The Interfaces tab lists chain contacts within 4 Å (residue counts, closest distance); selecting a pair highlights interface residues, focuses the camera, and "Isolate" keeps only that pair; the focus state is visible as `Interface A–B ×` in the chain bar |
| Overview | Title, PDB ID, method, resolution, deposition date, six statistics, unmodelled residues, chains and molecules, ligands |
| Sequence | The observed sequence per chain, letters coloured by secondary structure; click or arrow-key a residue; chain headers note unmodelled counts |
| Residue | Search by `A175`, `175`, `HIS87`, focus it, list neighbours within 4 Å (including ligands) with distances, show all atom coordinates. Clicking the selected residue again in the structure clears the selection (the pearl-grey sphere disappears) |
| Measure | Click two atoms to read the distance; a dashed line and the value appear on the canvas; Esc cancels |
| State | Export PNG saves the current canvas (with measurement annotations); view, selection, colouring and hidden chains are stored locally per structure and restored on reopen; Copy view emits state JSON, Restore view reads it from the clipboard or local storage |
| Export | Copy summary writes the structure summary to the clipboard; Ask the agent opens a new session draft (not sent) |

Bundled structures:

| ID | Name | Resolution | Size |
|---|---|---|---|
| 1CRN | Crambin (plant seed protein) | 1.50 Å | 46 residues / 1 chain |
| 1UBQ | Ubiquitin | 1.80 Å | 76 residues / 1 chain |
| 4HHB | Human deoxyhaemoglobin | 1.74 Å | 574 residues / 4 chains / 4 hemes / 5 chain interfaces / 221 waters |
| 6LU7 | SARS-CoV-2 main protease with N3 | 2.16 Å | 306 residues + inhibitor fragments |
| 1YCR | MDM2 with the p53 peptide | 2.60 Å | 98 residues / 2 chains / 1 interface |
| 1BMF | Bovine mitochondrial F1-ATPase | 2.85 Å | 2987 residues / 7 chains (3α + 3β + γ) |

## Install

Requires DeepSeek Harness desktop (client plugin for the web UI). `client.js` and the bundled structures
are committed, so no build step is needed after cloning.

```bash
git clone https://github.com/Constantine-mty/dsh-protein-workbench.git
```

1. Put the checkout anywhere, e.g. `~/plugins/dsh-protein-workbench`.
2. Add it as a dependency of the current DSH profile and register it as a bundle:

   ```json
   {
     "dependencies": {
       "dsh-protein-workbench": "link:/absolute/path/to/dsh-protein-workbench"
     },
     "dsh": {
       "profile": {
         "bundles": ["...", "dsh-protein-workbench"]
       }
     }
   }
   ```

3. Run `pnpm install` in that profile directory (or `pnpm add link:/absolute/path/to/dsh-protein-workbench`),
   then restart DeepSeek Harness.

> If your DSH build offers "install plugin from a local directory", you can pick the checkout directly.
> The plugin's own `cordis.patch.yml` inserts the left-rail entry; no routing changes are needed.

## Opening

After the plugin is enabled, the left rail shows a ribbon-shaped icon. Click it to open the workbench;
click another rail icon to leave.

## Palette and visual design

Data colours and interface colours are separate: the chrome only uses host theme tokens, the science
data uses fixed palettes. All three styles share the same render pipeline.

| Use | Modern (default) / Paper | Classic (optional) | Basis |
|---|---|---|---|
| Chains (Modern) | `#50B8AE` `#FCACB6` `#6686C4` `#485488` `#C8A4B8` `#8DCAC5` `#9A9EBD` `#DEA5B5` | — | Sampled from the RFdiffusion3 figure (teal/rose/blue/navy/mauve/pale), with generic names |
| Chains (Paper) | `#4FB9AF` `#FFE0AC` `#FFC6B2` `#FFACB7` `#D59AB5` `#9596C6` `#6686C5` `#4B5FAA` | Okabe–Ito `#0072B2` `#D55E00` `#009E73` `#CC79A7` `#56B4E9` `#E69F00` | The former is `IPD_PYMOL_COLORS` from RosettaCommons/atomworks; the latter is colour-blind safe |
| Elements / ligands | CPK / Jmol: C grey, N blue, O red, S yellow, P orange, Fe rust | Same | Standard structural-biology convention |
| Secondary structure | Rose `#E07A94`, amber `#E3AD5C`, slate `#A3ADB8` | A darker set | Keeps "warm = ordered, cool = disordered" |
| Waters | Soft blue beads | Dark red | Distinct from oxygen, not alarming |
| Interfaces | Gold Cα markers, other residues muted 68% toward the canvas | Same | Shape and colour redundancy; avoids chain/SS clashes |
| Canvas | White radial gradient with a contact shadow (Modern); warm white (Paper) | Theme-aware light/dark gradient | Modern/Paper match figure-style white backgrounds; Classic suits long dark sessions |
| Selection | Pearl-grey sphere (darker on light canvases, lighter on dark) with real shading | Same | No brand colour, so it never turns into a "black ball" in light themes |
| Hover | Whole-residue recolour plus a label | Same | Two-way lightening/deepening keeps it visible on any background |

Renderer details: spheres are analytic ray-impostors (exact eye ray, true normals, per-pixel depth);
sticks are screen-space quads intersecting a ray with a cylinder; ribbon cross-sections are ellipses,
loops are tubes; lighting is key + hemisphere + rim darkening + soft specular; a soft contact shadow is
drawn behind the model; supersampling starts at 1.5× to soften impostor edges. Type scale 18/14/12.5/11/10.5 px,
spacing multiples of 6/8/10/14, monospace only for IDs, coordinates and distances.
To retune a style, edit the palettes and lighting constants at the top of `src/client/40-viewer.js`;
UI colours still follow the host theme.

## Data

Structures come from [RCSB PDB](https://www.rcsb.org/) and are bundled as PDB text (only
ANISOU/SIGATM/SIGUIJ/MASTER records are removed; crystal waters are kept), so the panel works offline.
Sources, licences and per-entry links: [`data/README.md`](data/README.md).

## Build and test

```bash
node scripts/build.mjs   # src/ + data/ -> client.js (single file with gzip-compressed structures)
npm test                 # core 205 + render 124 + artifact 132 = 461 checks
```

- `test/core.test.mjs`: parses the real PDB files and checks parsing, secondary structure, bonds, mesh
  generation, camera framing/pan/focus, picking, residue search, unmodelled residues, chain interfaces,
  neighbour search and crystal waters;
- `test/render.test.mjs`: renders the shipped `client.js` with a tiny React stand-in and checks the chain
  bar, four tabs, sequence, neighbours, interface list, measurement readout, three palettes, style/water
  toggles and the ask-about-site button in both locales;
- `test/artifact.test.mjs`: decompresses the six embedded structures to verify counts, and checks the
  manifest, patch, icon, detail docs and dictionary completeness.

Actual WebGL pixels are outside the automated coverage (there is no browser control in the build host);
the renderer falls back to a 2D schematic when WebGL2 is unavailable. Light/dark themes, interface
highlighting and measurement annotations need a visual check in the app.

## Layout

```
package.json      dsh.bundle.patch + dsh.client
cordis.patch.yml  inserts the protein-workbench plugin row
LICENSE           MIT
.gitignore        node_modules, DS_Store, ...
index.js          host half (no-op, keeps plugin identity)
client.js         build output: rail icon + panel + WebGL renderer + embedded structures
src/core/         pure functions: PDB parsing, geometry/camera, interfaces and neighbours
src/client/       split client sources (icon, strings, utilities, view, assembly)
data/             PDB text and metadata used by the build
scripts/build.mjs concatenates the above into client.js
docs/             detail pages, preview and the full guide (GUIDE.md)
test/             parser, render-tree and artifact checks
```

## Limitations

- The rendering is a simplified cartoon/ball-and-stick view: no hydrogen bonds or molecular surfaces,
  no ray-traced shadows/SSAO, no sheet arrows; ribbon-loop joins are butted rather than blended, and
  long helices are not realigned to the secondary-structure frame, so some angles look "rotated";
- Crystal waters model oxygen only (these entries have no hydrogens), so each water is a single bead
  and no O–H direction is invented;
- Interfaces are defined by any heavy-atom contact within 4 Å (not SASA or ΔG); residue numbers are PDB
  author numbering, not UniProt;
- Unmodelled residues are inferred from SEQRES counts versus observed coordinates; internal gaps come
  from numbering jumps;
- PDB text only (no mmCIF); only the first model of a multi-model file; structures are never fetched
  from the network;
- No superposition/RMSD, mutation mapping, domain annotation, PAE or electron density; hand those to the
  agent in a session;
- Large structures (1BMF, ~23k atoms) may drop frames on low-end GPUs; switch to backbone or hide chains.
  PNG export is a bitmap of the current canvas without metadata;
- The panel never reads session logs or uploads data; only view state goes to local `localStorage`.

## License

Released under the **MIT** licence, see [LICENSE](LICENSE). Bundled structures come from
[RCSB PDB](https://www.rcsb.org/) (CC0); palette sources and per-entry links are listed in
[`data/README.md`](data/README.md) and [`docs/GUIDE.md`](docs/GUIDE.md).
