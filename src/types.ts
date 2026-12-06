export type V2 = [number, number];

export type Sym = 'full' | 'axial' | 'sym2' | 'sym3' | 'sym4';

/** Luminous intensity distribution, intensities in absolute cd for one luminaire. */
export interface Phot {
  cs: number[];
  gs: number[];
  vals: number[][];
  sym: Sym;
}

export interface LumType {
  id: string;
  name: string;
  maker: string;
  /** declared luminaire flux in lm (from file or input) */
  flux: number;
  watt: number;
  /** luminous area in m (length along C0, width along C90) */
  L: number;
  W: number;
  phot: Phot;
  source: 'ldt' | 'ies' | 'manual' | 'generic';
  fileName?: string;
  /** manual entry parameters, kept so the editor can reopen them */
  manual?: ManualSpec;
}

export interface ManualSpec {
  mode: 'lambert' | 'deep' | 'wide' | 'dirind' | 'table';
  n?: number;
  down?: number;
  table?: { g: number; c0: number; c90: number }[];
}

export interface Floor {
  id: string;
  name: string;
  elevation: number;
  height: number;
}

export interface Underlay {
  id: string;
  floorId: string;
  name: string;
  /** flat segments x1,y1,x2,y2 in m, base64 of Float32Array in the file */
  segs: Float32Array;
  layerOf: Uint16Array;
  layers: string[];
  hidden: string[];
  visible: boolean;
  opacity: number;
}

export interface Room {
  id: string;
  floorId: string;
  name: string;
  poly: V2[];
  height: number;
  workplane: number;
  border: number;
  rc: number;
  rw: number;
  rf: number;
  mf: number;
  targetEm: number;
  targetU0: number;
  /** UGR limit UGR_L (EN 12464-1), e.g. 19 for offices */
  ugrLimit?: number;
  /** observer positions for the UGR calculation */
  observers?: Observer[];
}

export interface Observer {
  x: number;
  y: number;
  /** eye height above floor, m (seated 1.2, standing 1.7) */
  h: number;
  /** viewing direction, degrees from the x axis */
  dir: number;
}

export interface UgrResult extends Observer { ugr: number | null; Lb: number; n: number }

export interface Lum {
  id: string;
  floorId: string;
  typeId: string;
  x: number;
  y: number;
  /** height of the light centre above the floor of its storey, m */
  z: number;
  /** rotation of the C0 direction from the x axis, degrees */
  rot: number;
}

/** furniture as a box from z0 to z1 (a table top is a thin box at desk height) */
export interface Furniture {
  id: string;
  floorId: string;
  kind: string;
  name: string;
  x: number;
  y: number;
  /** size along the local x axis and local y axis, m */
  w: number;
  d: number;
  z0: number;
  z1: number;
  /** rotation, degrees */
  rot: number;
  rho: number;
  /** evaluate the top surface as a task area */
  task: boolean;
}

/** wall drawn on the plan; the axis runs from (x1, y1) to (x2, y2), thickness t, height h */
export interface Wall {
  id: string;
  floorId: string;
  x1: number; y1: number; x2: number; y2: number;
  t: number;
  h: number;
}

export interface TaskResult { id: string; name: string; Em: number; Emin: number; Emax: number; U0: number; n: number; pts: [number, number, number][] }

export interface SurfaceResult { name: string; rho: number; E: number; Emin: number; Emax: number; L: number }

export interface PatchOut { c: number[]; du: number[]; dv: number[]; n: number[]; L: number; s: number }

export interface RoomResult {
  roomId: string;
  time: string;
  n: number;
  Em: number; Emin: number; Emax: number; U0: number; Ud: number;
  p: number;
  grid: { xs: number[]; ys: number[]; vals: (number | null)[] };
  disp: { x0: number; y0: number; dx: number; cols: number; rows: number; vals: (number | null)[] };
  surfaces: SurfaceResult[];
  power: number; area: number;
  dirShare: number; balance: number; patches: number; seconds: number;
  quality: number;
  patchOut?: PatchOut[];
  ugr?: UgrResult[];
  tasks?: TaskResult[];
}

export interface Project {
  version: 1;
  name: string;
  floors: Floor[];
  underlays: Underlay[];
  rooms: Room[];
  types: LumType[];
  lums: Lum[];
  furniture: Furniture[];
  walls: Wall[];
  results: Record<string, RoomResult>;
  activeTypeId: string | null;
}
