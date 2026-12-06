import { useEffect, useState } from 'react';
import { store, useStore, type Tool } from '../store';
import type { LumType, V2 } from '../types';
import type { CadData } from '../cad/import';
import PlanView from './PlanView';
import View3D from './View3D';
import { Props, Sidebar } from './Panels';
import { ImportDialog, LibraryDialog, LumEditor, ScaleDialog } from './Modals';
import { loadLibrary } from '../library';
import { calculate, handleDrop, initWatch, newFile, openProject, pickPlan, saveProject } from '../actions';
import { buildReport } from '../report';
import { fmt } from '../util';

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Auswahl', key: 'V' },
  { id: 'wallpick', label: 'Wand übernehmen', key: 'Q' },
  { id: 'wall', label: 'Wand', key: 'W' },
  { id: 'fill', label: 'Raum füllen', key: 'F' },
  { id: 'room', label: 'Raum zeichnen', key: 'P' },
  { id: 'rect', label: 'Rechteck', key: 'G' },
  { id: 'lum', label: 'Leuchte setzen', key: 'L' },
  { id: 'furn', label: 'Möbel', key: 'M' },
  { id: 'obs', label: 'UGR-Beobachter', key: 'U' },
  { id: 'scale', label: 'Massstab', key: '' },
  { id: 'origin', label: 'Nullpunkt', key: '' },
];

export default function App() {
  const { project: p, ui } = useStore();
  const [imp, setImp] = useState<{ name: string; data: CadData } | null>(null);
  const [edit, setEdit] = useState<{ t: LumType | null } | null>(null);
  const [scale, setScale] = useState<{ a: V2; b: V2 } | null>(null);
  const [quality, setQuality] = useState(1);
  const [libOpen, setLibOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => { void loadLibrary(); void initWatch(); const f = () => setLibOpen(true); window.addEventListener('lp-library', f); return () => window.removeEventListener('lp-library', f); }, []);
  useEffect(() => {
    let depth = 0;
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const enter = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { depth++; setDragging(true); } };
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const drop = (e: DragEvent) => {
      e.preventDefault(); depth = 0; setDragging(false);
      const files = [...(e.dataTransfer?.files || [])];
      if (files.length) void handleDrop(files, (name, data) => setImp({ name, data }));
    };
    window.addEventListener('dragover', over); window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);

  useEffect(() => { window.lp?.setTitle(`${p.name}${ui.dirty ? ' *' : ''} – Lichtplaner`); }, [p.name, ui.dirty]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName);
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); void saveProject(e.shiftKey); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); void openProject(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'n') { e.preventDefault(); void newFile(); }
      else if (!typing && e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); store.undo(); }
      else if (!typing && e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); store.redo(); }
      else if (!typing && !e.ctrlKey && !e.altKey) {
        const t = TOOLS.find((x) => x.key && x.key.toLowerCase() === e.key.toLowerCase());
        if (t && ui.view === '2d') store.ui({ tool: t.id });
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ui.view]);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (store.get().ui.dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  const floorRooms = p.rooms.filter((r) => r.floorId === ui.floorId);
  const report = async () => {
    if (!Object.keys(p.results).length) { store.ui({ status: 'Zuerst Räume berechnen' }); return; }
    store.ui({ busy: 'Erstelle Bericht …' });
    try { const r = await window.lp.printPdf({ html: buildReport(p), defaultName: `${p.name || 'Lichtberechnung'}.pdf` }); store.ui({ status: r ? `Bericht gespeichert: ${r}` : 'Bericht abgebrochen' }); }
    finally { store.ui({ busy: null }); }
  };
  const csv = async () => {
    const rows = [['Geschoss', 'Raum', 'Fläche m2', 'Leuchten', 'Em lx', 'Emin lx', 'Emax lx', 'U0', 'UGR max', 'Leistung W', 'W/m2', 'Em gefordert', 'U0 gefordert', 'UGR_L'].join(';')];
    for (const f of p.floors) for (const r of p.rooms.filter((x) => x.floorId === f.id)) {
      const s = p.results[r.id];
      const um = s?.ugr?.length ? Math.max(...s.ugr.map((u) => u.ugr ?? 0)) : null;
      rows.push([f.name, r.name, s ? s.area.toFixed(2) : '', s ? s.n : '', s ? s.Em.toFixed(0) : '', s ? s.Emin.toFixed(0) : '', s ? s.Emax.toFixed(0) : '', s ? s.U0.toFixed(2) : '', um == null ? '' : um < 10 ? '<10' : um.toFixed(1), s ? s.power.toFixed(0) : '', s ? (s.power / s.area).toFixed(2) : '', r.targetEm, r.targetU0, r.ugrLimit ?? 19].join(';'));
    }
    const res = await window.lp.saveFile({ title: 'Resultate exportieren', defaultName: `${p.name}-Resultate.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }], data: '﻿' + rows.join('\r\n') });
    if (res) store.ui({ status: `Exportiert: ${res}` });
  };

  return (
    <div className="app">
      <header className="bar">
        <div className="grp">
          <button className="tb" onClick={() => void newFile()} title="Strg+N">Neu</button>
          <button className="tb" onClick={() => void openProject()} title="Strg+O">Öffnen</button>
          <button className="tb" onClick={() => void saveProject(false)} title="Strg+S">Speichern</button>
          <button className="tb" onClick={() => void saveProject(true)} title="Strg+Shift+S">Speichern unter</button>
        </div>
        <div className="grp">
          <button className="tb" onClick={async () => { const f = await pickPlan(); if (f) setImp(f); }}>Plan importieren</button>
          <select className="tbs" value={ui.floorId} onChange={(e) => store.ui({ floorId: e.target.value, sel: null })} title="Geschoss">
            {p.floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
        <div className="grp">
          {TOOLS.map((t) => (
            <button key={t.id} className={'tb' + (ui.tool === t.id && ui.view === '2d' ? ' on' : '')} disabled={ui.view === '3d'} onClick={() => store.ui({ tool: t.id })} title={t.key ? `Taste ${t.key}` : ''}>{t.label}</button>
          ))}
        </div>
        <div className="grp">
          <button className="tb" onClick={() => store.undo()} title="Strg+Z">↶</button>
          <button className="tb" onClick={() => store.redo()} title="Strg+Y">↷</button>
        </div>
        <div className="grp">
          <button className={'tb' + (ui.view === '2d' ? ' on' : '')} onClick={() => store.ui({ view: '2d' })}>2D</button>
          <button className={'tb' + (ui.view === '3d' ? ' on' : '')} onClick={() => store.ui({ view: '3d', tool: 'select' })}>3D</button>
          <label className="tbc"><input type="checkbox" checked={ui.showColors} onChange={(e) => store.ui({ showColors: e.target.checked })} />Falschfarben</label>
          <label className="tbc"><input type="checkbox" checked={ui.showValues} onChange={(e) => store.ui({ showValues: e.target.checked })} />Werte</label>
        </div>
        <div className="grp right">
          <select className="tbs" value={quality} onChange={(e) => setQuality(+e.target.value)} title="Genauigkeit der Radiosity">
            <option value={1}>Genauigkeit normal</option><option value={2}>Genauigkeit fein</option><option value={3}>Genauigkeit sehr fein</option>
          </select>
          <button className="tb pri" disabled={!floorRooms.length || !!ui.busy} onClick={() => calculate(floorRooms.map((r) => r.id), quality)}>Berechnen</button>
          <button className="tb" onClick={report}>Bericht (PDF)</button>
          <button className="tb" onClick={csv}>CSV</button>
        </div>
      </header>
      <div className="main">
        <Sidebar onEditType={(t) => setEdit({ t })} />
        <div className="center">
          {ui.view === '2d' ? <PlanView onScale={(a, b) => setScale({ a, b })} /> : <View3D />}
          <Legend />
        </div>
        <Props onEditType={(t) => setEdit({ t })} quality={quality} />
      </div>
      <footer className="status"><span>{ui.status}</span><span>{ui.filePath ?? 'nicht gespeichert'}{ui.dirty ? ' *' : ''}</span></footer>
      {ui.busy && <div className="busy"><div><b>{ui.busy}</b>{ui.progress > 0 && <div className="pbar"><i style={{ width: `${Math.round(ui.progress * 100)}%` }} /></div>}</div></div>}
      {imp && <ImportDialog file={imp} onClose={() => setImp(null)} />}
      {edit && <LumEditor type={edit.t} onClose={() => setEdit(null)} />}
      {scale && <ScaleDialog a={scale.a} b={scale.b} onClose={() => setScale(null)} />}
      {libOpen && <LibraryDialog onClose={() => setLibOpen(false)} />}
      {dragging && <div className="dropzone">Loslassen: Leuchtendaten (LDT, IES, GLDF, ZPF, ZIP), Grundriss (DWG, DXF) oder Projekt (LPJ)</div>}
    </div>
  );
}

function Legend() {
  const { project: p, ui } = useStore();
  const rooms = p.rooms.filter((r) => r.floorId === ui.floorId && p.results[r.id]);
  if (!rooms.length || !ui.showColors) return null;
  let m = 0;
  rooms.forEach((r) => { m = Math.max(m, p.results[r.id].Emax, r.targetEm * 1.4); });
  return (
    <div className="legend">
      <span>Beleuchtungsstärke lx</span>
      <div className="ramp" />
      <div className="ticks">{[0, 0.25, 0.5, 0.75, 1].map((t) => <span key={t}>{fmt(m * t)}</span>)}</div>
    </div>
  );
}
