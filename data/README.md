# Bundled structures

Four entries from the Research Collaboratory for Structural Bioinformatics
Protein Data Bank (RCSB PDB), downloaded as PDB-format text:

| File | Source | Contents |
|---|---|---|
| `1CRN.pdb` | https://files.rcsb.org/download/1CRN.pdb | crambin, 1.50 Å |
| `1UBQ.pdb` | https://files.rcsb.org/download/1UBQ.pdb | ubiquitin, 1.80 Å |
| `4HHB.pdb` | https://files.rcsb.org/download/4HHB.pdb | human deoxyhaemoglobin, 1.74 Å |
| `6LU7.pdb` | https://files.rcsb.org/download/6LU7.pdb | SARS-CoV-2 main protease with N3, 2.16 Å |
| `1YCR.pdb` | https://files.rcsb.org/download/1YCR.pdb | MDM2 bound to the p53 transactivation domain, 2.60 Å |
| `1BMF.pdb` | https://files.rcsb.org/download/1BMF.pdb | bovine mitochondrial F1-ATPase, 7 chains, 2.85 Å |

PDB data is released into the public domain under
[CC0 1.0](https://www.rcsb.org/pages/policies); attribution is not required,
and the provenance above is kept for reproducibility.

## Edits applied before packing

- `ANISOU`, `SIGATM`, `SIGUIJ` and `MASTER` records removed — not used by the viewer;
- trailing `END` record removed.

Crystal waters are kept: the panel hides them by default and shows them with the
Water toggle. These entries model water oxygens only, so waters render as single
spheres rather than O–H molecules. Coordinates, occupancies, B-factors, headers,
`SEQRES`, `HELIX`, `SHEET`, `HETNAM` and `CONECT` records are untouched.
`scripts/build.mjs` gzips the text into `client.js`; `test/artifact.test.mjs`
re-inflates it and checks the counts, waters included.

## Adding another entry

1. Download `<ID>.pdb` into this directory and drop the records listed above.
2. Add its localized name and note to `data/meta.json`.
3. Add the id to `ORDER` in `scripts/build.mjs`.
4. Rebuild (`node scripts/build.mjs`) and rerun `npm test`; the artifact test
   table lists each entry's expected counts, so add the new row there too.

Keep entries small: every bundled structure ships inside the Client module.
