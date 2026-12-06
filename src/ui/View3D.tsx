import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../store';
import { ccw, bbox, wallEndExt } from '../geometry';
import { falseColor } from '../util';

/** Dollhouse view: walls face inwards, so the walls nearest to the camera are culled. */
export default function View3D() {
  const { project: p, ui } = useStore();
  const host = useRef<HTMLDivElement>(null);
  const ctx = useRef<{ r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; ctl: OrbitControls; group: THREE.Group; raf: number } | null>(null);

  useEffect(() => {
    const el = host.current!;
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(window.devicePixelRatio);
    r.setSize(el.clientWidth, el.clientHeight);
    r.setClearColor(0x2a2d31);
    el.appendChild(r.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 0.05, 2000);
    cam.up.set(0, 0, 1);
    const ctl = new OrbitControls(cam, r.domElement);
    ctl.enableDamping = true;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.2));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(5, -8, 12); scene.add(dl);
    const group = new THREE.Group(); scene.add(group);
    const loop = () => { ctl.update(); r.render(scene, cam); ctx.current!.raf = requestAnimationFrame(loop); };
    ctx.current = { r, scene, cam, ctl, group, raf: 0 };
    loop();
    const ro = new ResizeObserver(() => { r.setSize(el.clientWidth, el.clientHeight); cam.aspect = el.clientWidth / el.clientHeight; cam.updateProjectionMatrix(); });
    ro.observe(el);
    return () => { cancelAnimationFrame(ctx.current!.raf); ro.disconnect(); r.dispose(); el.removeChild(r.domElement); ctx.current = null; };
  }, []);

  useEffect(() => {
    const c = ctx.current; if (!c) return;
    c.group.children.forEach((o) => { (o as THREE.Mesh).geometry?.dispose?.(); });
    c.group.clear();
    const floor = p.floors.find((f) => f.id === ui.floorId);
    if (!floor) return;
    const rooms = p.rooms.filter((r) => r.floorId === floor.id);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    // luminance reference over all results
    const Ls: number[] = [];
    rooms.forEach((r) => p.results[r.id]?.patchOut?.forEach((q) => { if (q.s !== 1) Ls.push(q.L); }));
    Ls.sort((a, b) => a - b);
    const Lref = Ls[Math.floor(Ls.length * 0.97)] || 1;
    const sm = Math.max(1, ...rooms.map((r) => Math.max(p.results[r.id]?.Emax || 0, r.targetEm * 1.4)));
    for (const r of rooms) {
      const poly = ccw(r.poly), b = bbox(poly);
      x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
      const res = p.results[r.id];
      if (res?.patchOut && !ui.showColors) {
        // luminance render from radiosity patches
        const pos: number[] = [], col: number[] = [];
        for (const q of res.patchOut) {
          if (q.s === 1) continue;
          const v = Math.min(1, Math.pow(Math.min(1.2, q.L / Lref), 1 / 2.2) * 0.92 + 0.03);
          const cr = [q.du[1] * q.dv[2] - q.du[2] * q.dv[1], q.du[2] * q.dv[0] - q.du[0] * q.dv[2], q.du[0] * q.dv[1] - q.du[1] * q.dv[0]];
          const ok = cr[0] * q.n[0] + cr[1] * q.n[1] + cr[2] * q.n[2] > 0;
          const cs = ok ? [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] : [[-0.5, -0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]];
          for (const [u, w] of cs) {
            pos.push(q.c[0] + q.du[0] * u + q.dv[0] * w, q.c[1] + q.du[1] * u + q.dv[1] * w, q.c[2] + q.du[2] * u + q.dv[2] * w);
            col.push(v, v * 0.99, v * 0.96);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals();
        c.group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide })));
        continue;
      }
      // floor
      const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
      const fg = new THREE.ShapeGeometry(shape);
      let fmat: THREE.Material = new THREE.MeshLambertMaterial({ color: 0xbdb8ae });
      if (res && ui.showColors) {
        const cv = document.createElement('canvas'); cv.width = res.disp.cols; cv.height = res.disp.rows;
        const gg = cv.getContext('2d')!, im = gg.createImageData(cv.width, cv.height);
        for (let j = 0; j < res.disp.rows; j++) for (let i = 0; i < res.disp.cols; i++) {
          const v = res.disp.vals[j * res.disp.cols + i], o = ((res.disp.rows - 1 - j) * res.disp.cols + i) * 4;
          const [R, G, B] = v == null ? [190, 185, 175] : falseColor(v / sm);
          im.data[o] = R; im.data[o + 1] = G; im.data[o + 2] = B; im.data[o + 3] = 255;
        }
        gg.putImageData(im, 0, 0);
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
        const uv: number[] = [];
        const pa = fg.getAttribute('position');
        for (let i = 0; i < pa.count; i++) uv.push((pa.getX(i) - res.disp.x0) / (res.disp.cols * res.disp.dx), (pa.getY(i) - res.disp.y0) / (res.disp.rows * res.disp.dx));
        fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        fmat = new THREE.MeshBasicMaterial({ map: tex });
      }
      const fm = new THREE.Mesh(fg, fmat); fm.position.z = res && ui.showColors ? r.workplane * 0 + 0.002 : 0; c.group.add(fm);
      // walls (inward normals, front side only)
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], bq = poly[(i + 1) % poly.length];
        const g = new THREE.BufferGeometry();
        const v = [a[0], a[1], 0, bq[0], bq[1], r.height, bq[0], bq[1], 0, a[0], a[1], 0, a[0], a[1], r.height, bq[0], bq[1], r.height];
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.computeVertexNormals();
        c.group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xe9e6df, side: THREE.FrontSide })));
        const e = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0], a[1], r.height), new THREE.Vector3(bq[0], bq[1], r.height), new THREE.Vector3(bq[0], bq[1], 0)]);
        c.group.add(new THREE.Line(e, new THREE.LineBasicMaterial({ color: 0x8a4a1d })));
      }
    }
    // walls drawn on the plan (transparent, so the rooms stay visible)
    const fw = p.walls.filter((q) => q.floorId === floor.id);
    for (const w of fw) {
      const len0 = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (len0 < 0.01) continue;
      const [e1, e2] = wallEndExt(w, fw), len = len0 + e1 + e2, sh = (e2 - e1) / 2, ux = (w.x2 - w.x1) / len0, uy = (w.y2 - w.y1) / len0;
      const geo = new THREE.BoxGeometry(len, w.t, w.h);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xd8d4cc, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      m.position.set((w.x1 + w.x2) / 2 + ux * sh, (w.y1 + w.y2) / 2 + uy * sh, w.h / 2); m.rotation.z = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
      c.group.add(m);
      const ed = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x5b5f66 }));
      ed.position.copy(m.position); ed.rotation.copy(m.rotation); c.group.add(ed);
    }
    // furniture (in the luminance render the furniture faces come from the radiosity patches)
    for (const f of p.furniture.filter((q) => q.floorId === floor.id)) {
      const inLum = !ui.showColors && rooms.some((r) => p.results[r.id]?.patchOut && ccw(r.poly).length && p.results[r.id]!.patchOut!.some((q) => q.s === 3));
      if (inLum) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(f.w, f.d, Math.max(0.01, f.z1 - f.z0)), new THREE.MeshLambertMaterial({ color: f.z1 > 1.2 ? 0x9c8a72 : 0xc8b79c }));
      m.position.set(f.x, f.y, (f.z0 + f.z1) / 2); m.rotation.z = f.rot * Math.PI / 180;
      c.group.add(m);
    }
    // luminaires
    for (const l of p.lums.filter((q) => q.floorId === floor.id)) {
      const t = p.types.find((q) => q.id === l.typeId);
      const L = Math.max(t?.L || 0.2, 0.1), W = Math.max(t?.W || 0.2, 0.1);
      const m = new THREE.Mesh(new THREE.BoxGeometry(L, W, 0.04), new THREE.MeshBasicMaterial({ color: 0xfffbe6 }));
      m.position.set(l.x, l.y, l.z); m.rotation.z = l.rot * Math.PI / 180;
      c.group.add(m);
    }
    // underlay
    for (const u of p.underlays.filter((q) => q.floorId === floor.id && q.visible)) {
      const hid = new Set(u.hidden.map((h) => u.layers.indexOf(h)));
      const pos: number[] = [];
      for (let i = 0, k = 0; i < u.segs.length; i += 4, k++) if (!hid.has(u.layerOf[k])) pos.push(u.segs[i], u.segs[i + 1], -0.01, u.segs[i + 2], u.segs[i + 3], -0.01);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      c.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x8c9096 })));
    }
    if (Number.isFinite(x0)) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.max(x1 - x0, y1 - y0, 4);
      if (!(c as any).placed) { c.cam.position.set(cx + span * 0.9, cy - span * 1.6, span * 1.4); c.ctl.target.set(cx, cy, 0); (c as any).placed = true; }
    }
  }, [p, ui.floorId, ui.showColors]);

  return <div className="v3d" ref={host}><div className="hint">3D-Ansicht: linke Maustaste dreht, rechte verschiebt, Mausrad zoomt. „Falschfarben“ aus zeigt die Leuchtdichte aus der Radiosity.</div></div>;
}
