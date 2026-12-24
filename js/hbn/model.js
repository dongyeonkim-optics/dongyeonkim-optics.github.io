// Pure physics and geometry of the hBN scene. No DOM.
// Data copied from the reference module (Kim & Hashemi, 2D Mater. 13, 045002, 2026); test/ checks it.
export const DC0 = 2930; // MHz, zero-strain Dc (PBE 2x2x1)
export const EC0 = 2042; // MHz, zero-strain Ec
export const SLOPE = [-341.8, 126.1]; // biaxial [dDc/de, dEc/de], MHz per % strain
export const NN_BIAXIAL = [2.4991, 2.5847, 2.6717, 2.7597, 2.8477]; // N31-N35 in angstrom at -2..+2 %
export const FREQ_MAX = 5600; // MHz, end of the ruler
export const EPS_MAX = 2; // %, largest stretch shown
export const EXAGGERATE = 5; // stretch displacements are drawn this much larger
export const A = 2.505; // lattice constant, angstrom
export const BOND = A / Math.sqrt(3);
export const AXIS_DEG = -59.1; // N31 -> N35

export function freqsAt(eps) {
  const Dc = DC0 + SLOPE[0] * eps;
  const Ec = EC0 + SLOPE[1] * eps;
  return { Dc, Ec, f: [Dc + Ec, 2 * Ec, Math.abs(Dc - Ec)] };
}

export function nnAt(eps) {
  const t = Math.min(Math.max(eps + 2, 0), 4);
  const i = Math.min(Math.floor(t), 3);
  return NN_BIAXIAL[i] + (NN_BIAXIAL[i + 1] - NN_BIAXIAL[i]) * (t - i);
}

// Lattice indices: boron at i*a1 + j*a2, nitrogen at that site + one bond at 30 degrees.
// The vacancy is boron (0,0). Carbon replaces the neighbouring boron (1,0).
export const isVacancy = (i, j) => i === 0 && j === 0;
export const isCarbon = (i, j) => i === 1 && j === 0;
export const siteB = (i, j) => [i * A + (j * A) / 2, (j * A * Math.sqrt(3)) / 2];
export const siteN = (i, j) => { const [x, y] = siteB(i, j); return [x + BOND * Math.cos(Math.PI / 6), y + BOND / 2]; };

// The two nitrogens beside the vacancy that are not bonded to the carbon move apart on relaxation.
const N31 = siteN(-1, 0), N35 = siteN(0, -1);
const ideal = Math.hypot(N35[0] - N31[0], N35[1] - N31[1]);
const ax = [Math.cos((AXIS_DEG * Math.PI) / 180), Math.sin((AXIS_DEG * Math.PI) / 180)];
/** Displacement [dx, dy] of nitrogen (i,j) from its ideal site, in angstrom, at zero stretch. */
export function relaxN(i, j) {
  const sign = i === -1 && j === 0 ? -1 : i === 0 && j === -1 ? 1 : 0;
  const h = (sign * (nnAt(0) - ideal)) / 2;
  return [h * ax[0], h * ax[1]];
}

/** Drawn scale factor of the whole sheet at stretch eps (percent). */
export const drawnScale = (eps) => 1 + (EXAGGERATE * eps) / 100;
