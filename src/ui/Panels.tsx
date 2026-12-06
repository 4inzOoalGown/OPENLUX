import { useEffect, useState } from 'react';
import { store, useStore, upd, dropResults } from '../store';
import type { Floor, LumType, Room } from '../types';
import { fmt, num, uid } from '../util';
import { area, inside } from '../geometry';
import { FURN, furnPreset, deleteWall, updateWall, arrangeLums, calculate, deleteSelection, importLumFiles, setStandardObservers, suggestCount, updateFurniture, updateLums, updateRoom } from '../actions';
import type { Furniture, Wall } from '../types';
import { compile } from '../photometry';
import Polar from './Polar';

export function NumField({ label, value, onChange, unit, step = 'any', min, max, pct }: { label: string; value: number; onChange: (v: number) => void; unit?: string; step?: string; min?: number; max?: number; pct?: boolean }) {
  const show = (v: number) => (Number.isFinite(v) ? String(+(pct ? v * 100 : v).toFixed(pct ? 1 : 4)) : '');
  const [s, setS] = useState(show(value));
  useEffect(() => setS(show(value)), [value]); // eslint-disable-line
  const commit = () => {
    let v = num(s);
    if (!Number.isFinite(v)) { setS(show(value)); return; }
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    v = pct ? v / 100 : v;
    if (Math.abs(v - value) > 1e-12) onChange(v); else setS(show(value));
  };
  return (
    <label className="fld">{label && <span>{label}</span>}
      <span className="uw"><input value={s} inputMode="decimal" step={step} onChange={(e) => setS(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); } }} />{unit && <i>{unit}</i>}</span>
    </label>
  );
}
function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [s, setS] = useState(value);
  useEffect(() => setS(value), [value]);
  return <label className="fld"><span>{label}</span><input value={s} onChange={(e) => setS(e.target.value)} onBlur={() => s !== value && onChange(s)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} /></label>;
}

// ------------------------------------------------------------ Sidebar
export function Sidebar({ onEditType }: { onEditType: (t: LumType | null) => void }) {
  const { project: p, ui } = useStore();
  const rooms = p.rooms.filter((r) => r.floorId === ui.floorId);
  const unders = p.underlays.filter((u) => u.floorId === ui.floorId);
  const sel = ui.sel;
  const addFloor = () => {
    const last = p.floors[p.floors.length - 1];
    const f: Floor = { id: uid('f'), name: `${p.floors.length}. Obergeschoss`, elevation: (last?.elevation || 0) + (last?.height || 2.8) + 0.3, height: last?.height || 2.8 };
    store.edit((q) => ({ ...q, floors: [...q.floors, f] }));
    store.ui({ floorId: f.id, sel: { kind: 'floor', id: f.id } });
  };
  return (
    <aside className="side">
      <section>
        <h3>Geschosse <button className="mini" onClick={addFloor} title="Geschoss hinzufügen">+</button></h3>
        {p.floors.map((f) => (
          <div key={f.id} className={'item' + (f.id === ui.floorId ? ' on' : '')} onClick={() => store.ui({ floorId: f.id, sel: { kind: 'floor', id: f.id } })}>
            <b>{f.name}</b><small>{fmt(f.elevation, 2)} m</small>
          </div>
        ))}
      </section>
      <section>
        <h3>Pläne</h3>
        {!unders.length && <p className="muted">Noch kein Grundriss. „Plan importieren“ lädt DWG oder DXF.</p>}
        {unders.map((u) => (
          <div key={u.id} className={'item' + (sel?.kind === 'underlay' && sel.id === u.id ? ' sel' : '')} onClick={() => store.ui({ sel: { kind: 'underlay', id: u.id } })}>
            <input type="checkbox" checked={u.visible} onClick={(e) => e.stopPropagation()} onChange={(e) => store.edit((q) => ({ ...q, underlays: upd(q.underlays, u.id, { visible: e.target.checked }) }))} />
            <b>{u.name}</b>
          </div>
        ))}
      </section>
      <section>
        <h3>Räume</h3>
        {!rooms.length && <p className="muted">Mit „Raum zeichnen“ oder „Rechteck“ auf dem Plan anlegen.</p>}
        {rooms.map((r) => {
          const res = p.results[r.id];
          return (
            <div key={r.id} className={'item' + (sel?.kind === 'room' && sel.id === r.id ? ' sel' : '')} onClick={() => store.ui({ sel: { kind: 'room', id: r.id } })}>
              <b>{r.name}</b>
              <small className={res ? (res.Em >= r.targetEm && res.U0 >= r.targetU0 ? 'ok' : 'bad') : ''}>{res ? `${fmt(res.Em)} lx` : `${fmt(Math.abs(area(r.poly)), 1)} m²`}</small>
            </div>
          );
        })}
      </section>
      <section>
        <h3>Wände <small className="muted">{p.walls.filter((w) => w.floorId === ui.floorId).length}</small></h3>
        <div className="g3">
          <NumField label="Dicke" unit="m" value={ui.wallT} min={0.03} max={1} onChange={(v) => store.ui({ wallT: v })} />
          <NumField label="Höhe" unit="m" value={ui.wallH ?? (p.floors.find((f) => f.id === ui.floorId)?.height ?? 2.8)} min={1} max={20} onChange={(v) => store.ui({ wallH: v })} />
          <label className="fld"><span>Achse</span><select value={ui.wallAlign} onChange={(e) => store.ui({ wallAlign: e.target.value as 'center' | 'left' | 'right' })}><option value="center">Mitte</option><option value="left">links</option><option value="right">rechts</option></select></label>
        </div>
        <div className="row2">
          <button className={'btn sm' + (ui.tool === 'wallpick' ? ' pri' : '')} onClick={() => store.ui({ tool: 'wallpick', view: '2d' })}>Wand übernehmen</button>
          <button className={'btn sm' + (ui.tool === 'wall' ? ' pri' : '')} onClick={() => store.ui({ tool: 'wall', view: '2d' })}>Wand zeichnen</button>
          <button className={'btn sm' + (ui.tool === 'fill' ? ' pri' : '')} onClick={() => store.ui({ tool: 'fill', view: '2d' })}>Raum füllen</button>
        </div>
      </section>
      <section>
        <h3>Möbel <small className="muted">{p.furniture.filter((f) => f.floorId === ui.floorId).length} im Geschoss</small></h3>
        <button className={'btn sm' + (ui.tool === 'furn' ? ' pri' : '')} onClick={() => store.ui({ tool: 'furn', view: '2d', sel: null })}>Möbel-Katalog …</button>
      </section>
      <section className="grow">
        <h3>Leuchten</h3>
        <div className="row2"><button className="btn sm pri" onClick={() => window.dispatchEvent(new Event('lp-library'))}>Bibliothek …</button><button className="btn sm" onClick={importLumFiles}>LDT/IES/ZIP laden</button><button className="btn sm" onClick={() => onEditType(null)}>Eingeben …</button></div>
        {p.types.map((t) => {
          const used = p.lums.filter((l) => l.typeId === t.id).length;
          return (
            <div key={t.id} className={'item type' + (sel?.kind === 'type' && sel.id === t.id ? ' sel' : '')} onClick={() => store.ui({ sel: { kind: 'type', id: t.id } })}>
              <input type="radio" name="activeType" title="Aktiver Typ zum Setzen" checked={p.activeTypeId === t.id} onClick={(e) => e.stopPropagation()} onChange={() => store.edit((q) => ({ ...q, activeTypeId: t.id }))} />
              <span><b>{t.name}</b><small>{fmt(t.flux)} lm, {fmt(t.watt, 1)} W{used ? `, ${used} gesetzt` : ''}</small></span>
            </div>
          );
        })}
      </section>
    </aside>
  );
}

// ------------------------------------------------------------ Properties
export function Props({ onEditType, quality }: { onEditType: (t: LumType | null) => void; quality: number }) {
  const { project: p, ui } = useStore();
  const sel = ui.sel;
  if (ui.tool === 'furn' && sel?.kind !== 'furn') return <FurnCatalog />;
  if (ui.multi.length > 1) return <MultiLum ids={ui.multi} />;
  if (sel?.kind === 'room') { const r = p.rooms.find((x) => x.id === sel.id); if (r) return <RoomProps r={r} quality={quality} />; }
  if (sel?.kind === 'lum') { const l = p.lums.find((x) => x.id === sel.id); if (l) return <MultiLum ids={[l.id]} />; }
  if (sel?.kind === 'type') { const t = p.types.find((x) => x.id === sel.id); if (t) return <TypeProps t={t} onEdit={onEditType} />; }
  if (sel?.kind === 'furn') { const f = p.furniture.find((x) => x.id === sel.id); if (f) return <FurnProps f={f} />; }
  if (sel?.kind === 'wall') { const w = p.walls.find((x) => x.id === sel.id); if (w) return <WallProps w={w} />; }
  if (sel?.kind === 'underlay') {
    const u = p.underlays.find((x) => x.id === sel.id);
    if (u) return (
      <div className="props">
        <h2>Plan</h2>
        <TextField label="Name" value={u.name} onChange={(v) => store.edit((q) => ({ ...q, underlays: upd(q.underlays, u.id, { name: v }) }))} />
        <label className="fld"><span>Deckkraft</span><input type="range" min={0.1} max={1} step={0.05} value={u.opacity} onChange={(e) => store.set((q) => ({ ...q, underlays: upd(q.underlays, u.id, { opacity: +e.target.value }) }))} /></label>
        <h3>Layer ({u.layers.length})</h3>
        <div className="row2"><button className="btn sm" onClick={() => store.edit((q) => ({ ...q, underlays: upd(q.underlays, u.id, { hidden: [] }) }))}>Alle ein</button><button className="btn sm" onClick={() => store.edit((q) => ({ ...q, underlays: upd(q.underlays, u.id, { hidden: [...u.layers] }) }))}>Alle aus</button></div>
        <div className="layers">
          {u.layers.map((l) => (
            <label key={l} className="chk"><input type="checkbox" checked={!u.hidden.includes(l)} onChange={(e) => store.edit((q) => ({ ...q, underlays: upd(q.underlays, u.id, { hidden: e.target.checked ? u.hidden.filter((h) => h !== l) : [...u.hidden, l] }) }))} />{l}</label>
          ))}
        </div>
        <button className="btn danger" onClick={deleteSelection}>Plan entfernen</button>
      </div>
    );
  }
  if (sel?.kind === 'floor') {
    const f = p.floors.find((x) => x.id === sel.id);
    if (f) return (
      <div className="props">
        <h2>Geschoss</h2>
        <TextField label="Name" value={f.name} onChange={(v) => store.edit((q) => ({ ...q, floors: upd(q.floors, f.id, { name: v }) }))} />
        <NumField label="Höhenlage (OK Boden)" unit="m" value={f.elevation} onChange={(v) => store.edit((q) => ({ ...q, floors: upd(q.floors, f.id, { elevation: v }) }))} />
        <NumField label="Raumhöhe für neue Räume" unit="m" value={f.height} min={1.5} onChange={(v) => store.edit((q) => ({ ...q, floors: upd(q.floors, f.id, { height: v }) }))} />
        {p.floors.length > 1 && <button className="btn danger" onClick={async () => {
          const r = await window.lp.confirm({ message: `${f.name} mit allen Räumen, Leuchten und Plänen löschen?`, buttons: ['Löschen', 'Abbrechen'] });
          if (r !== 0) return;
          store.edit((q) => ({ ...q, floors: q.floors.filter((x) => x.id !== f.id), rooms: q.rooms.filter((x) => x.floorId !== f.id), lums: q.lums.filter((x) => x.floorId !== f.id), underlays: q.underlays.filter((x) => x.floorId !== f.id) }));
          store.ui({ floorId: store.get().project.floors[0].id, sel: null });
        }}>Geschoss löschen</button>}
      </div>
    );
  }
  return <ProjectProps quality={quality} />;
}

function ProjectProps({ quality }: { quality: number }) {
  const { project: p, ui } = useStore();
  const rooms = p.rooms.filter((r) => r.floorId === ui.floorId);
  const done = rooms.filter((r) => p.results[r.id]);
  return (
    <div className="props">
      <h2>Projekt</h2>
      <TextField label="Projektname" value={p.name} onChange={(v) => store.edit((q) => ({ ...q, name: v }))} />
      <p className="muted">{p.floors.length} Geschoss(e), {p.rooms.length} Räume, {p.lums.length} Leuchten, {p.types.length} Leuchtentypen.</p>
      <h3>So gehst du vor</h3>
      <ol className="steps">
        <li>„Plan importieren“: DWG oder DXF laden, Einheit prüfen, unnötige Layer ausblenden.</li>
        <li>Falls der Massstab nicht stimmt: „Massstab“ und eine bekannte Strecke anklicken.</li>
        <li>Räume mit „Raum zeichnen“ (Ecken anklicken, rastet an Planlinien ein) oder „Rechteck“ anlegen.</li>
        <li>Leuchtendaten laden (LDT/IES vom Hersteller) oder eingeben, dann im Raum „Leuchten anordnen“ oder einzeln setzen.</li>
        <li>„Berechnen“ rechnet alle Räume des Geschosses mit Direkt- und Indirektlicht.</li>
        <li>„Bericht (PDF)“ erstellt die Dokumentation.</li>
      </ol>
      {rooms.length > 0 && <button className="btn pri" onClick={() => calculate(rooms.map((r) => r.id), quality)}>Alle Räume dieses Geschosses berechnen</button>}
      {done.length > 0 && <p className="muted">{done.length} von {rooms.length} Räumen berechnet.</p>}
    </div>
  );
}

function RoomProps({ r, quality }: { r: Room; quality: number }) {
  const { project: p } = useStore();
  const res = p.results[r.id];
  const lums = p.lums.filter((l) => l.floorId === r.floorId && inside(r.poly, l.x, l.y));
  const t = p.types.find((x) => x.id === p.activeTypeId) || p.types[0];
  const [ar, setAr] = useState({ nx: 3, ny: 2, z: r.height - 0.05, rot: 0, replace: true });
  useEffect(() => setAr((a) => ({ ...a, z: r.height - 0.05 })), [r.id, r.height]);
  const A = Math.abs(area(r.poly));
  const okE = res && res.Em >= r.targetEm, okU = res && res.U0 >= r.targetU0;
  const lim = r.ugrLimit ?? 19, ugrMax = res?.ugr?.length ? Math.max(...res.ugr.map((u) => u.ugr ?? 0)) : null;
  const okG = ugrMax == null || ugrMax <= lim;
  return (
    <div className="props">
      <h2>Raum</h2>
      <TextField label="Bezeichnung" value={r.name} onChange={(v) => store.edit((q) => ({ ...q, rooms: upd(q.rooms, r.id, { name: v }) }))} />
      <p className="muted">{fmt(A, 2)} m², {r.poly.length} Ecken, {lums.length} Leuchten</p>
      <div className="g3">
        <NumField label="Raumhöhe" unit="m" value={r.height} min={1.5} onChange={(v) => updateRoom(r.id, { height: v })} />
        <NumField label="Nutzebene" unit="m" value={r.workplane} min={0} onChange={(v) => updateRoom(r.id, { workplane: v })} />
        <NumField label="Randzone" unit="m" value={r.border} min={0} onChange={(v) => updateRoom(r.id, { border: v })} />
      </div>
      <div className="g3">
        <NumField label="ρ Decke" unit="%" pct value={r.rc} min={0} max={95} onChange={(v) => updateRoom(r.id, { rc: v })} />
        <NumField label="ρ Wände" unit="%" pct value={r.rw} min={0} max={95} onChange={(v) => updateRoom(r.id, { rw: v })} />
        <NumField label="ρ Boden" unit="%" pct value={r.rf} min={0} max={95} onChange={(v) => updateRoom(r.id, { rf: v })} />
      </div>
      <div className="g3">
        <NumField label="Wartungsfaktor" value={r.mf} min={0.1} max={1} onChange={(v) => updateRoom(r.id, { mf: v })} />
        <NumField label="Ēm gefordert" unit="lx" value={r.targetEm} min={1} onChange={(v) => store.edit((q) => ({ ...q, rooms: upd(q.rooms, r.id, { targetEm: v }) }))} />
        <NumField label="U0 gefordert" value={r.targetU0} min={0} max={1} onChange={(v) => store.edit((q) => ({ ...q, rooms: upd(q.rooms, r.id, { targetU0: v }) }))} />
      </div>

      <h3>UGR-Blendung</h3>
      <div className="g3">
        <NumField label="UGR-Grenzwert" value={r.ugrLimit ?? 19} min={10} max={30} onChange={(v) => store.edit((q) => ({ ...q, rooms: upd(q.rooms, r.id, { ugrLimit: v }) }))} />
        <span className="muted" style={{ gridColumn: 'span 2', alignSelf: 'end' }}>Büro 19, Klassenzimmer 19, Technisches Zeichnen 16, Verkehrsflächen 28</span>
      </div>
      {(r.observers || []).length > 0 ? (
        <table className="tbl obs"><thead><tr><th>#</th><th>Augenhöhe</th><th>Blick</th><th /></tr></thead>
          <tbody>{(r.observers || []).map((o, i) => (
            <tr key={i}><td>{i + 1}</td>
              <td><NumField label="" unit="m" value={o.h} min={0.3} onChange={(v) => updateRoom(r.id, { observers: r.observers!.map((x, j) => (j === i ? { ...x, h: v } : x)) })} /></td>
              <td><NumField label="" unit="°" value={o.dir} onChange={(v) => updateRoom(r.id, { observers: r.observers!.map((x, j) => (j === i ? { ...x, dir: ((v % 360) + 360) % 360 } : x)) })} /></td>
              <td><button className="mini" title="Beobachter entfernen" onClick={() => updateRoom(r.id, { observers: r.observers!.filter((_, j) => j !== i) })}>×</button></td></tr>
          ))}</tbody></table>
      ) : <p className="muted">Keine eigenen Beobachter: gerechnet wird an jeder Wandmitte, 0.6 m im Raum, Augenhöhe 1.2 m, Blick in den Raum. Eigene setzt du mit dem Werkzeug „UGR-Beobachter“.</p>}
      <div className="row2">
        <button className="btn sm" onClick={() => setStandardObservers(r.id)}>Standard-Beobachter setzen</button>
        {(r.observers || []).length > 0 && <button className="btn sm" onClick={() => updateRoom(r.id, { observers: [] })}>Alle entfernen</button>}
      </div>

      <h3>Leuchten anordnen</h3>
      <label className="fld"><span>Typ</span>
        <select value={t?.id || ''} onChange={(e) => store.edit((q) => ({ ...q, activeTypeId: e.target.value }))}>{p.types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </label>
      <div className="g3">
        <NumField label="Anzahl x" value={ar.nx} min={1} max={60} onChange={(v) => setAr({ ...ar, nx: Math.round(v) })} />
        <NumField label="Anzahl y" value={ar.ny} min={1} max={60} onChange={(v) => setAr({ ...ar, ny: Math.round(v) })} />
        <NumField label="Lichtpunkthöhe" unit="m" value={ar.z} min={0.3} onChange={(v) => setAr({ ...ar, z: v })} />
      </div>
      <div className="g3">
        <label className="fld"><span>Drehung</span><select value={ar.rot} onChange={(e) => setAr({ ...ar, rot: +e.target.value })}><option value={0}>0°</option><option value={90}>90°</option></select></label>
        <label className="chk" style={{ gridColumn: 'span 2' }}><input type="checkbox" checked={ar.replace} onChange={(e) => setAr({ ...ar, replace: e.target.checked })} />vorhandene ersetzen</label>
      </div>
      <div className="row2">
        <button className="btn sm" disabled={!t} onClick={() => { const s = suggestCount(p, r, t!); setAr({ ...ar, nx: s.nx, ny: s.ny }); store.ui({ status: `Vorschlag nach Wirkungsgradverfahren: ${s.n} Leuchten` }); }}>Anzahl vorschlagen</button>
        <button className="btn sm pri" disabled={!t} onClick={() => arrangeLums(r.id, t!.id, ar.nx, ar.ny, ar.z, ar.rot, ar.replace)}>Anordnen</button>
      </div>

      <h3>Berechnung</h3>
      <button className="btn pri wide" disabled={!lums.length} onClick={() => calculate([r.id], quality)}>{res ? 'Neu berechnen' : 'Raum berechnen'}</button>
      {!res && <p className="muted">{lums.length ? 'Noch nicht berechnet oder nach einer Änderung verworfen.' : 'Noch keine Leuchten im Raum.'}</p>}
      {res && (
        <>
          <div className="kpi">
            <div><span>Ēm</span><b className={okE ? 'ok' : 'bad'}>{fmt(res.Em)} lx</b></div>
            <div><span>Emin</span><b>{fmt(res.Emin)} lx</b></div>
            <div><span>Emax</span><b>{fmt(res.Emax)} lx</b></div>
            <div><span>U0</span><b className={okU ? 'ok' : 'bad'}>{fmt(res.U0, 2)}</b></div>
            <div><span>Emin/Emax</span><b>{fmt(res.Ud, 2)}</b></div>
            <div><span>Leistung</span><b>{fmt(res.power)} W</b></div>
            <div><span>W/m²</span><b>{fmt(res.power / res.area, 2)}</b></div>
            <div><span>W/m²/100 lx</span><b>{fmt(res.power / res.area / (res.Em / 100), 2)}</b></div>
            <div><span>UGR max</span><b className={okG ? 'ok' : 'bad'}>{ugrMax == null ? '–' : ugrMax < 10 ? '< 10' : fmt(ugrMax, 1)}</b></div>
            <div><span>UGR-Grenzwert</span><b>{fmt(lim)}</b></div>
          </div>
          <p className={'verdict ' + (okE && okU && okG ? 'ok' : 'bad')}>{okE && okU && okG ? `Erfüllt: Ēm ≥ ${fmt(r.targetEm)} lx, U0 ≥ ${fmt(r.targetU0, 2)}, UGR ≤ ${fmt(lim)}` : [!okE && `Ēm unter ${fmt(r.targetEm)} lx`, !okU && `U0 unter ${fmt(r.targetU0, 2)}`, !okG && `UGR über ${fmt(lim)}`].filter(Boolean).join(', ')}</p>
          {res.ugr && res.ugr.length > 0 && (
            <table className="tbl"><thead><tr><th>Beobachter</th><th>Augenhöhe</th><th>Blick</th><th>Lb cd/m²</th><th>UGR</th></tr></thead>
              <tbody>{res.ugr.map((u, i) => <tr key={i}><td>{i + 1} ({fmt(u.x, 1)} / {fmt(u.y, 1)})</td><td>{fmt(u.h, 2)} m</td><td>{fmt(u.dir)}°</td><td>{fmt(u.Lb, 1)}</td><td className={u.ugr != null && u.ugr > lim ? 'bad' : 'ok'}>{u.ugr == null ? '< 10' : fmt(u.ugr, 1)}</td></tr>)}</tbody></table>
          )}
          {res.tasks && res.tasks.length > 0 && (
            <table className="tbl"><thead><tr><th>Arbeitsfläche</th><th>Ē</th><th>Emin</th><th>U0</th></tr></thead>
              <tbody>{res.tasks.map((t) => <tr key={t.id} onClick={() => store.ui({ sel: { kind: 'furn', id: t.id } })} style={{ cursor: 'pointer' }}><td>{t.name}</td><td className={t.Em >= r.targetEm ? 'ok' : 'bad'}>{fmt(t.Em)} lx</td><td>{fmt(t.Emin)} lx</td><td className={t.U0 >= r.targetU0 ? 'ok' : 'bad'}>{fmt(t.U0, 2)}</td></tr>)}</tbody></table>
          )}
          <table className="tbl"><thead><tr><th>Fläche</th><th>ρ</th><th>Ē</th><th>Emin</th><th>Emax</th><th>L̄</th></tr></thead>
            <tbody>{res.surfaces.map((s) => <tr key={s.name}><td>{s.name}</td><td>{fmt(s.rho * 100)} %</td><td>{fmt(s.E)}</td><td>{fmt(s.Emin)}</td><td>{fmt(s.Emax)}</td><td>{fmt(s.L, 1)}</td></tr>)}</tbody></table>
          <p className="muted">Raster {res.grid.xs.length} × {res.grid.ys.length} (p = {fmt(res.p, 2)} m), Direktanteil {fmt(res.dirShare * 100)} %, Lichtstrombilanz {fmt(res.balance * 100, 1)} %, {res.patches} Flächenelemente, {fmt(res.seconds, 1)} s.</p>
        </>
      )}
      <button className="btn danger" onClick={deleteSelection}>Raum löschen</button>
    </div>
  );
}

function MultiLum({ ids }: { ids: string[] }) {
  const { project: p } = useStore();
  const ls = p.lums.filter((l) => ids.includes(l.id));
  if (!ls.length) return null;
  const l = ls[0], one = ls.length === 1;
  return (
    <div className="props">
      <h2>{one ? 'Leuchte' : `${ls.length} Leuchten`}</h2>
      <label className="fld"><span>Typ</span>
        <select value={ls.every((x) => x.typeId === l.typeId) ? l.typeId : ''} onChange={(e) => updateLums(ids, { typeId: e.target.value })}>
          {!ls.every((x) => x.typeId === l.typeId) && <option value="">gemischt</option>}
          {p.types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {one && <div className="g3"><NumField label="x" unit="m" value={l.x} onChange={(v) => updateLums(ids, { x: v })} /><NumField label="y" unit="m" value={l.y} onChange={(v) => updateLums(ids, { y: v })} /><span /></div>}
      <div className="g3">
        <NumField label="Lichtpunkthöhe" unit="m" value={l.z} min={0.1} onChange={(v) => updateLums(ids, { z: v })} />
        <NumField label="Drehung" unit="°" value={l.rot} onChange={(v) => updateLums(ids, { rot: ((v % 360) + 360) % 360 })} />
        <span />
      </div>
      <p className="muted">R dreht um 90°, Pfeiltasten schieben 5 cm (mit Shift 50 cm), Entf löscht.</p>
      <button className="btn danger" onClick={deleteSelection}>Löschen</button>
    </div>
  );
}

function TypeProps({ t, onEdit }: { t: LumType; onEdit: (t: LumType | null) => void }) {
  const { project: p } = useStore();
  const c = compile(t.phot);
  const used = p.lums.filter((l) => l.typeId === t.id).length;
  return (
    <div className="props">
      <h2>Leuchtentyp</h2>
      <TextField label="Bezeichnung" value={t.name} onChange={(v) => store.edit((q) => ({ ...q, types: upd(q.types, t.id, { name: v }) }))} />
      <TextField label="Hersteller" value={t.maker} onChange={(v) => store.edit((q) => ({ ...q, types: upd(q.types, t.id, { maker: v }) }))} />
      <div className="g3">
        <NumField label="Leistung" unit="W" value={t.watt} min={0} onChange={(v) => store.edit((q) => ({ ...q, types: upd(q.types, t.id, { watt: v }) }))} />
        <NumField label="Länge" unit="m" value={t.L} min={0} onChange={(v) => store.edit((q) => dropResults({ ...q, types: upd(q.types, t.id, { L: v }) }, roomsUsing(q, t.id)))} />
        <NumField label="Breite" unit="m" value={t.W} min={0} onChange={(v) => store.edit((q) => dropResults({ ...q, types: upd(q.types, t.id, { W: v }) }, roomsUsing(q, t.id)))} />
      </div>
      <div className="kpi">
        <div><span>Lichtstrom (integriert)</span><b>{fmt(c.flux)} lm</b></div>
        <div><span>Angabe</span><b>{fmt(t.flux)} lm</b></div>
        <div><span>Nach unten</span><b>{fmt(c.down * 100)} %</b></div>
        <div><span>Lichtausbeute</span><b>{t.watt ? fmt(c.flux / t.watt) + ' lm/W' : '–'}</b></div>
      </div>
      <Polar phot={t.phot} />
      <p className="muted">C0–C180 braun, C90–C270 blau gestrichelt. Quelle: {t.source === 'ldt' ? 'EULUMDAT' : t.source === 'ies' ? 'IES LM-63' : t.source === 'manual' ? 'Eingabe' : 'generisch (Beispiel)'}{t.fileName ? `, ${t.fileName}` : ''}. Symmetrie: {t.phot.sym}, {t.phot.cs.length} C-Ebenen, {t.phot.gs.length} Winkel.</p>
      <div className="row2">
        {(t.source === 'manual' || t.source === 'generic') && <button className="btn sm" onClick={() => onEdit(t)}>Lichtverteilung bearbeiten</button>}
        <button className="btn sm" onClick={() => store.edit((q) => ({ ...q, activeTypeId: t.id }))}>Zum Setzen wählen</button>
      </div>
      <button className="btn danger" disabled={used > 0} title={used ? 'Wird noch verwendet' : ''} onClick={() => { store.edit((q) => ({ ...q, types: q.types.filter((x) => x.id !== t.id), activeTypeId: q.activeTypeId === t.id ? q.types.find((x) => x.id !== t.id)?.id ?? null : q.activeTypeId })); store.ui({ sel: null }); }}>{used ? `Typ wird ${used}× verwendet` : 'Typ löschen'}</button>
    </div>
  );
}

const roomsUsing = (q: ReturnType<typeof store.get>['project'], tid: string) => q.rooms.filter((r) => q.lums.some((l) => l.typeId === tid && l.floorId === r.floorId && inside(r.poly, l.x, l.y))).map((r) => r.id);

function FurnProps({ f }: { f: Furniture }) {
  const { project: p } = useStore();
  const res = Object.values(p.results).flatMap((r) => r.tasks || []).find((t) => t.id === f.id);
  const up = (patch: Partial<Furniture>) => updateFurniture([f.id], patch);
  return (
    <div className="props">
      <h2>Möbel</h2>
      <TextField label="Bezeichnung" value={f.name} onChange={(v) => up({ name: v })} />
      <div className="g3">
        <NumField label="Breite (x)" unit="m" value={f.w} min={0.05} onChange={(v) => up({ w: v })} />
        <NumField label="Tiefe (y)" unit="m" value={f.d} min={0.02} onChange={(v) => up({ d: v })} />
        <NumField label="Drehung" unit="°" value={f.rot} onChange={(v) => up({ rot: ((v % 360) + 360) % 360 })} />
      </div>
      <div className="g3">
        <NumField label="Unterkante" unit="m" value={f.z0} min={0} onChange={(v) => up({ z0: Math.min(v, f.z1 - 0.01) })} />
        <NumField label="Oberkante" unit="m" value={f.z1} min={0.02} onChange={(v) => up({ z1: Math.max(v, f.z0 + 0.01) })} />
        <NumField label="Reflexion" unit="%" pct value={f.rho} min={0} max={95} onChange={(v) => up({ rho: v })} />
      </div>
      <div className="g3">
        <NumField label="x" unit="m" value={f.x} onChange={(v) => up({ x: v })} />
        <NumField label="y" unit="m" value={f.y} onChange={(v) => up({ y: v })} />
        <span />
      </div>
      <label className="chk"><input type="checkbox" checked={f.task} onChange={(e) => up({ task: e.target.checked })} />Oberfläche als Arbeitsfläche bewerten</label>
      <p className="muted">Ein Tisch ist eine dünne Platte auf Tischhöhe, darunter fällt Licht durch. Schränke und Regale stehen als Block ab Boden. Möbel werfen Schatten und reflektieren Licht in der Berechnung.</p>
      {res && (
        <div className="kpi">
          <div><span>Ē Arbeitsfläche</span><b>{fmt(res.Em)} lx</b></div>
          <div><span>Emin</span><b>{fmt(res.Emin)} lx</b></div>
          <div><span>Emax</span><b>{fmt(res.Emax)} lx</b></div>
          <div><span>U0</span><b>{fmt(res.U0, 2)}</b></div>
        </div>
      )}
      <p className="muted">Ziehen verschiebt, R dreht um 90°, Pfeiltasten schieben 5 cm, Entf löscht.</p>
      <button className="btn danger" onClick={deleteSelection}>Möbel löschen</button>
    </div>
  );
}

function WallProps({ w }: { w: Wall }) {
  const { project: p, ui } = useStore();
  const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
  return (
    <div className="props">
      <h2>Wand</h2>
      <p className="muted">Länge {fmt(len, 2)} m, von {fmt(w.x1, 2)} / {fmt(w.y1, 2)} bis {fmt(w.x2, 2)} / {fmt(w.y2, 2)}</p>
      <div className="g3">
        <NumField label="Dicke" unit="m" value={w.t} min={0.03} max={1} onChange={(v) => updateWall(w.id, { t: v })} />
        <NumField label="Höhe" unit="m" value={w.h} min={0.5} max={20} onChange={(v) => updateWall(w.id, { h: v })} />
        <NumField label="Länge" unit="m" value={len} min={0.05} onChange={(v) => { const k = v / (len || 1); updateWall(w.id, { x2: w.x1 + (w.x2 - w.x1) * k, y2: w.y1 + (w.y2 - w.y1) * k }); }} />
      </div>
      <button className="btn sm" onClick={() => store.edit((q) => ({ ...q, walls: q.walls.map((x) => (x.floorId === w.floorId ? { ...x, h: w.h } : x)) }))}>Alle Wände des Geschosses auf {fmt(w.h, 2)} m</button>
      <p className="muted">Räume entstehen mit „Raum füllen“: in den umschlossenen Bereich klicken. Die Raumhöhe kommt von den Wänden und lässt sich beim Raum ändern. Freistehende Wände in einem Raum werfen in der Berechnung Schatten.</p>
      <button className="btn danger" onClick={() => deleteWall(w.id)}>Wand löschen</button>
      <span hidden>{p.walls.length}{ui.floorId}</span>
    </div>
  );
}

function FurnCatalog() {
  const { ui } = useStore();
  const cats = [...new Set(Object.values(FURN).map((f) => f.cat))];
  const t = furnPreset(ui.furnKind), base = FURN[ui.furnKind];
  const set = (patch: Partial<{ w: number; d: number; z0: number; z1: number; rho: number; task: boolean }>) => store.ui((u) => ({ furnOver: { ...u.furnOver, [u.furnKind]: { ...(u.furnOver[u.furnKind] || {}), ...patch } } }));
  const changed = !!ui.furnOver[ui.furnKind] && Object.keys(ui.furnOver[ui.furnKind]).length > 0;
  return (
    <div className="props">
      <h2>Möbel-Katalog</h2>
      <p className="muted">Möbel wählen, Masse bei Bedarf anpassen, dann in den Plan klicken. Jeder Klick setzt ein Möbel. R dreht das gewählte Möbel um 90°.</p>
      <div className="furncard sel">
        <FurnIcon k={ui.furnKind} />
        <div><b>{base.name}</b><small>{fmt(t.w * 100)} × {fmt(t.d * 100)} cm, Höhe {fmt(t.z1 * 100)} cm{t.task ? ', Arbeitsfläche' : ''}</small></div>
      </div>
      <div className="g3">
        <NumField label="Breite" unit="cm" value={t.w * 100} min={2} onChange={(v) => set({ w: v / 100 })} />
        <NumField label="Tiefe" unit="cm" value={t.d * 100} min={2} onChange={(v) => set({ d: v / 100 })} />
        <NumField label="Höhe" unit="cm" value={t.z1 * 100} min={2} onChange={(v) => set({ z1: v / 100, z0: t.z0 > 0.1 && t.z1 - t.z0 < 0.1 ? v / 100 - (t.z1 - t.z0) : t.z0 })} />
      </div>
      <div className="g3">
        <NumField label="Unterkante" unit="cm" value={t.z0 * 100} min={0} onChange={(v) => set({ z0: Math.min(v / 100, t.z1 - 0.01) })} />
        <NumField label="Reflexion" unit="%" pct value={t.rho} min={0} max={95} onChange={(v) => set({ rho: v })} />
        <label className="chk"><input type="checkbox" checked={t.task} onChange={(e) => set({ task: e.target.checked })} />Arbeitsfläche</label>
      </div>
      {changed && <button className="btn sm" onClick={() => store.ui((u) => { const o = { ...u.furnOver }; delete o[u.furnKind]; return { furnOver: o }; })}>Standardwerte</button>}
      {cats.map((c) => (
        <div key={c}>
          <h3>{c}</h3>
          <div className="furngrid">
            {Object.entries(FURN).filter(([, f]) => f.cat === c).map(([k, f]) => (
              <button key={k} className={'furncard' + (ui.furnKind === k ? ' sel' : '')} onClick={() => store.ui({ furnKind: k, tool: 'furn', sel: null })} title={f.name}>
                <FurnIcon k={k} />
                <div><b>{f.name}</b><small>{fmt(f.w * 100)} × {fmt(f.d * 100)} × {fmt(f.z1 * 100)}</small></div>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** small top view of a preset */
function FurnIcon({ k }: { k: string }) {
  const f = FURN[k] || FURN.block, m = Math.max(f.w, f.d), w = (f.w / m) * 34, d = (f.d / m) * 34;
  const tall = f.z1 > 1.2, slab = f.z1 - f.z0 < 0.1;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      <rect x={22 - w / 2} y={22 - d / 2} width={w} height={d} rx="2" fill={tall ? '#9c8a72' : '#d9ccb4'} stroke="#5c4d3a" strokeWidth="1.5" />
      {slab && <rect x={22 - w / 2 + 3} y={22 - d / 2 + 3} width={Math.max(1, w - 6)} height={Math.max(1, d - 6)} fill="none" stroke="#5c4d3a" strokeDasharray="2 2" />}
    </svg>
  );
}
