import { useMemo, useState } from 'react';
import type { CadData } from '../cad/import';
import { UNIT_FACTOR, UNIT_NAMES, guessUnits } from '../cad/import';
import { addFromLibrary, addUnderlay, importLumToLibrary, saveType, setWatch } from '../actions';
import { MAKER_LINKS, builtinLibrary, removeFromLibrary, useLibrary, type LibEntry } from '../library';
import { store, useStore, dropResults } from '../store';
import type { LumType, ManualSpec, V2 } from '../types';
import { fmt, num, uid } from '../util';
import { compile, manualPhot } from '../photometry';
import Polar from './Polar';

function Modal({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div className="modalbg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ CAD import
export function ImportDialog({ file, onClose }: { file: { name: string; data: CadData }; onClose: () => void }) {
  const { project: p, ui } = useStore();
  const d = file.data;
  const [units, setUnits] = useState(guessUnits(d));
  const [hidden, setHidden] = useState<string[]>(() => d.layers.filter((l) => /dim|bema|mass|text|schrift|hatch|schraff|defpoints|achse|axis/i.test(l)));
  const [floorId, setFloorId] = useState(ui.floorId);
  const [origin, setOrigin] = useState<'zero' | 'keep'>('zero');
  const f = UNIT_FACTOR[units] || 1;
  const w = (d.ext.x1 - d.ext.x0) * f, h = (d.ext.y1 - d.ext.y0) * f;
  const perLayer = useMemo(() => { const c = new Map<number, number>(); d.layerOf.forEach((k) => c.set(k, (c.get(k) || 0) + 1)); return c; }, [d]);
  const top = Object.entries(d.counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ');
  return (
    <Modal title={`Grundriss importieren: ${file.name}`} onClose={onClose} wide>
      <p className="muted">{(d.segs.length / 4).toLocaleString('de-CH')} Linien aus {d.layers.length} Layern. Elemente: {top}.</p>
      <div className="g3">
        <label className="fld"><span>Einheit der Zeichnung</span>
          <select value={units} onChange={(e) => setUnits(+e.target.value)}>{[4, 5, 6, 1, 2].map((u) => <option key={u} value={u}>{UNIT_NAMES[u]}{u === d.units ? ' (laut Datei)' : ''}</option>)}</select>
        </label>
        <label className="fld"><span>Geschoss</span>
          <select value={floorId} onChange={(e) => setFloorId(e.target.value)}>{p.floors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <label className="fld"><span>Nullpunkt</span>
          <select value={origin} onChange={(e) => setOrigin(e.target.value as 'zero' | 'keep')}><option value="zero">Plan nach 0/0 schieben</option><option value="keep">Koordinaten behalten</option></select>
        </label>
      </div>
      <p className={w > 300 || h > 300 || w < 2 ? 'bad' : 'muted'}>Ausdehnung mit dieser Einheit: etwa {fmt(w, 1)} × {fmt(h, 1)} m{w > 300 || h > 300 ? '. Das wirkt zu gross, Einheit prüfen.' : w < 2 ? '. Das wirkt zu klein, Einheit prüfen.' : '.'}</p>
      <h3>Layer</h3>
      <div className="row2"><button className="btn sm" onClick={() => setHidden([])}>Alle ein</button><button className="btn sm" onClick={() => setHidden([...d.layers])}>Alle aus</button></div>
      <div className="layers tall">
        {d.layers.map((l, i) => (
          <label key={l} className="chk"><input type="checkbox" checked={!hidden.includes(l)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((x) => x !== l) : [...hidden, l])} />{l}<small>{perLayer.get(i) || 0}</small></label>
        ))}
      </div>
      <p className="muted">Bemassung, Text und Schraffuren sind vorsorglich ausgeblendet. Die Layer kannst du später unter „Pläne“ umschalten.</p>
      <div className="acts">
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn pri" onClick={() => { addUnderlay(file.name, d, f, hidden, floorId, origin); store.ui({ floorId }); onClose(); }}>Importieren</button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ scale
export function ScaleDialog({ a, b, onClose }: { a: V2; b: V2; onClose: () => void }) {
  const { ui } = useStore();
  const cur = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [s, setS] = useState(cur.toFixed(3));
  const apply = () => {
    const real = num(s);
    if (!(real > 0) || !(cur > 0)) return;
    const k = real / cur;
    store.edit((p) => ({ ...p, underlays: p.underlays.map((u) => {
      if (u.floorId !== ui.floorId) return u;
      const segs = new Float32Array(u.segs.length);
      for (let i = 0; i < segs.length; i++) segs[i] = u.segs[i] * k;
      return { ...u, segs };
    }) }));
    store.ui({ tool: 'select', status: `Pläne dieses Geschosses um Faktor ${fmt(k, 5)} skaliert` });
    window.dispatchEvent(new Event('lp-fit'));
    onClose();
  };
  return (
    <Modal title="Massstab setzen" onClose={onClose}>
      <p>Gemessene Länge: <b>{fmt(cur, 3)} m</b>. Wie lang ist diese Strecke in Wirklichkeit?</p>
      <label className="fld"><span>Echte Länge</span><span className="uw"><input autoFocus value={s} onChange={(e) => setS(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} /><i>m</i></span></label>
      <p className="muted">Alle Pläne dieses Geschosses werden skaliert. Bereits gezeichnete Räume bleiben, wie sie sind.</p>
      <div className="acts"><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn pri" onClick={apply}>Skalieren</button></div>
    </Modal>
  );
}

// ------------------------------------------------------------ luminaire editor
const DEFAULT_TABLE = Array.from({ length: 19 }, (_, i) => ({ g: i * 10, c0: i * 10 < 90 ? +(318 * Math.cos(i * 10 * Math.PI / 180)).toFixed(0) : 0, c90: i * 10 < 90 ? +(318 * Math.cos(i * 10 * Math.PI / 180)).toFixed(0) : 0 }));

export function LumEditor({ type, onClose }: { type: LumType | null; onClose: () => void }) {
  const [name, setName] = useState(type?.name ?? 'Eigene Leuchte');
  const [maker, setMaker] = useState(type?.maker ?? '');
  const [flux, setFlux] = useState(String(type?.flux ?? 4000));
  const [watt, setWatt] = useState(String(type?.watt ?? 32));
  const [L, setL] = useState(String(((type?.L ?? 0.6) * 1000).toFixed(0)));
  const [W, setW] = useState(String(((type?.W ?? 0.6) * 1000).toFixed(0)));
  const [spec, setSpec] = useState<ManualSpec>(type?.manual ?? { mode: 'lambert', n: 3, down: 0.7, table: DEFAULT_TABLE });
  const table = spec.table ?? DEFAULT_TABLE;
  const fl = num(flux);
  const phot = useMemo(() => manualPhot({ ...spec, table }, fl > 0 ? fl : 1000), [spec, fl, table]);
  const cflux = useMemo(() => compile(phot).flux, [phot]);
  const save = () => {
    const t: LumType = {
      id: type?.id ?? uid('t'), name: name || 'Eigene Leuchte', maker, flux: spec.mode === 'table' ? cflux : (fl > 0 ? fl : 1000), watt: Math.max(0, num(watt) || 0),
      L: Math.max(0, num(L) || 0) / 1000, W: Math.max(0, num(W) || 0) / 1000, phot, source: 'manual', manual: { ...spec, table },
    };
    saveType(t);
    if (type) store.set((q) => dropResults(q, q.rooms.map((r) => r.id).filter((id) => q.results[id] && q.lums.some((l) => l.typeId === t.id))));
    onClose();
  };
  const setRow = (i: number, k: 'c0' | 'c90', v: string) => setSpec({ ...spec, table: table.map((r, j) => (j === i ? { ...r, [k]: num(v) || 0 } : r)) });
  return (
    <Modal title={type ? 'Leuchte bearbeiten' : 'Leuchte eingeben'} onClose={onClose} wide>
      <div className="edgrid">
        <div>
          <div className="g2">
            <label className="fld"><span>Bezeichnung</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="fld"><span>Hersteller</span><input value={maker} onChange={(e) => setMaker(e.target.value)} /></label>
          </div>
          <div className="g4">
            <label className="fld"><span>Lichtstrom</span><span className="uw"><input value={flux} onChange={(e) => setFlux(e.target.value)} /><i>lm</i></span></label>
            <label className="fld"><span>Leistung</span><span className="uw"><input value={watt} onChange={(e) => setWatt(e.target.value)} /><i>W</i></span></label>
            <label className="fld"><span>Länge (C0)</span><span className="uw"><input value={L} onChange={(e) => setL(e.target.value)} /><i>mm</i></span></label>
            <label className="fld"><span>Breite (C90)</span><span className="uw"><input value={W} onChange={(e) => setW(e.target.value)} /><i>mm</i></span></label>
          </div>
          <label className="fld"><span>Lichtverteilung</span>
            <select value={spec.mode} onChange={(e) => setSpec({ ...spec, mode: e.target.value as ManualSpec['mode'] })}>
              <option value="lambert">Breitstrahlend, lambertsch (Panel, Opal)</option>
              <option value="wide">Sehr breit (Lichtband, Batwing-ähnlich)</option>
              <option value="deep">Tiefstrahlend (Downlight, Reflektor)</option>
              <option value="dirind">Direkt/indirekt (Pendelleuchte)</option>
              <option value="table">Tabelle aus Datenblatt (cd/klm)</option>
            </select>
          </label>
          {spec.mode === 'deep' && <label className="fld"><span>Bündelung n (I = I0 · cosⁿ γ), 1 = breit, 6 = eng</span><input value={spec.n ?? 3} onChange={(e) => setSpec({ ...spec, n: Math.max(0.5, num(e.target.value) || 3) })} /></label>}
          {spec.mode === 'dirind' && <label className="fld"><span>Anteil nach unten</span><span className="uw"><input value={Math.round((spec.down ?? 0.7) * 100)} onChange={(e) => setSpec({ ...spec, down: Math.min(1, Math.max(0, (num(e.target.value) || 0) / 100)) })} /><i>%</i></span></label>}
          {spec.mode === 'table' && (
            <div className="scrollbox">
              <table className="tbl"><thead><tr><th>γ</th><th>C0–C180</th><th>C90–C270</th></tr></thead>
                <tbody>{table.map((r, i) => (
                  <tr key={r.g}><td>{r.g}°</td>
                    <td><input className="cell" value={r.c0} onChange={(e) => setRow(i, 'c0', e.target.value)} /></td>
                    <td><input className="cell" value={r.c90} onChange={(e) => setRow(i, 'c90', e.target.value)} /></td></tr>
                ))}</tbody></table>
            </div>
          )}
          <p className="muted">{spec.mode === 'table' ? `Werte in cd/klm, multipliziert mit dem Lichtstrom. Integrierter Lichtstrom: ${fmt(cflux)} lm.` : 'Die Verteilung wird auf den eingegebenen Lichtstrom skaliert.'} Für genaue Resultate die LDT- oder IES-Datei des Herstellers laden.</p>
        </div>
        <div><Polar phot={phot} /></div>
      </div>
      <div className="acts"><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn pri" onClick={save}>Speichern</button></div>
    </Modal>
  );
}

// ------------------------------------------------------------ luminaire library
export function LibraryDialog({ onClose }: { onClose: () => void }) {
  const own = useLibrary();
  const lib = useMemo(() => [...own, ...builtinLibrary()], [own]);
  const [q, setQ] = useState('');
  const [maker, setMaker] = useState('');
  const [sel, setSel] = useState<LibEntry | null>(null);
  const [links, setLinks] = useState(own.length === 0);
  const makers = useMemo(() => [...new Set(lib.map((t) => t.maker || 'ohne Hersteller'))].sort((a, b) => a.localeCompare(b, 'de')), [lib]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = lib.filter((t) => (!maker || (t.maker || 'ohne Hersteller') === maker) && words.every((w) => `${t.maker} ${t.name} ${t.fileName ?? ''} ${Math.round(t.flux)} ${Math.round(t.watt)}`.toLowerCase().includes(w)));
  const shown = list.slice(0, 400);
  return (
    <Modal title={`Leuchtenbibliothek (${own.length} eigene, ${lib.length - own.length} generische)`} onClose={onClose} wide>
      <p className="muted">Die Bibliothek bleibt auf diesem PC und steht in jedem Projekt zur Verfügung. Leuchten, die du ins Projekt lädst, landen automatisch auch hier.</p>
      <WatchToggle />
      <div className="row2">
        <button className="btn sm" onClick={() => importLumToLibrary(false)}>Dateien hinzufügen (LDT, IES, GLDF, ZPF, ZIP)</button>
        <button className="btn sm" onClick={() => importLumToLibrary(true)}>Ganzen Ordner hinzufügen</button>
        <button className="btn sm" onClick={() => setLinks(!links)}>{links ? 'Herstellerseiten ausblenden' : 'Herstellerseiten'}</button>
      </div>
      {links && (
        <div className="makers">
          <p className="muted">Leuchtendaten holst du dir auf der Herstellerseite: Leuchte suchen, Produktseite öffnen, bei den Downloads die Datei <b>LDT</b> (EULUMDAT) oder <b>IES</b> speichern, bei Zumtobel die Produktdatei (Z→), bei neueren Herstellern oft eine GLDF-Datei. ZIP-Pakete und ganze Ordner kannst du direkt übernehmen oder ins Programmfenster ziehen. Die Links öffnen deinen Browser, der Lichtplaner selbst bleibt offline.</p>
          {[...new Set(MAKER_LINKS.map((m) => m.group))].map((g) => (
            <div key={g}>
              <h3 className="mkh">{g}</h3>
              <div className="mk">{MAKER_LINKS.filter((m) => m.group === g).map((m) => <a key={m.name} href={m.url} target="_blank" rel="noreferrer" title={m.note}><b>{m.name}</b><small>{m.note}</small></a>)}</div>
            </div>
          ))}
        </div>
      )}
      <div className="g2">
        <label className="fld"><span>Suche (Name, Hersteller, Lumen, Watt)</span><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="z. B. Downlight 2000" /></label>
        <label className="fld"><span>Hersteller</span><select value={maker} onChange={(e) => setMaker(e.target.value)}><option value="">alle ({lib.length})</option>{makers.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
      </div>
      <div className="libgrid">
        <div className="scrollbox tall">
          <table className="tbl lib"><thead><tr><th>Hersteller</th><th>Leuchte</th><th>lm</th><th>W</th><th>lm/W</th></tr></thead>
            <tbody>{shown.map((t) => (
              <tr key={t.id} className={sel?.id === t.id ? 'on' : ''} onClick={() => setSel(t)} onDoubleClick={() => addFromLibrary(t)}>
                <td>{t.maker || '–'}</td><td className="nm">{t.name}</td><td>{fmt(t.flux)}</td><td>{fmt(t.watt, 1)}</td><td>{t.lmw ? fmt(t.lmw) : '–'}</td></tr>
            ))}</tbody></table>
          {!lib.length && <p className="muted" style={{ padding: 10 }}>Noch leer. Lade Leuchtendaten von den Herstellerseiten und füge sie hier hinzu.</p>}
          {list.length > shown.length && <p className="muted" style={{ padding: 8 }}>{list.length - shown.length} weitere, Suche verfeinern.</p>}
        </div>
        <div>
          {sel ? (
            <>
              <h3>{sel.name}</h3>
              <p className="muted">{sel.maker || 'ohne Hersteller'}{sel.fileName ? `, ${sel.fileName}` : ''}</p>
              {sel.id.startsWith('gen-') && <p className="muted">Generische Leuchte mit typischen Datenblattwerten, kein echtes Produkt. Für die verbindliche Planung die LDT-Datei des Herstellers verwenden.</p>}
              <Polar phot={sel.phot} />
              <p className="muted">{fmt(sel.flux)} lm, {fmt(sel.watt, 1)} W, Leuchtfläche {fmt(sel.L * 1000)} × {fmt(sel.W * 1000)} mm</p>
              <div className="row2">
                <button className="btn sm pri" onClick={() => addFromLibrary(sel)}>Ins Projekt übernehmen</button>
                {!sel.id.startsWith('gen-') && <button className="btn sm" onClick={() => { void removeFromLibrary([sel.id]); setSel(null); }}>Aus Bibliothek entfernen</button>}
              </div>
            </>
          ) : <p className="muted">Leuchte anklicken für Lichtverteilung und Daten. Doppelklick übernimmt sie direkt ins Projekt.</p>}
        </div>
      </div>
      <div className="acts"><button className="btn" onClick={onClose}>Schliessen</button></div>
    </Modal>
  );
}

function WatchToggle() {
  const { ui } = useStore();
  const on = !!ui.watchDir;
  return (
    <label className={'watch' + (on ? ' on' : '')}>
      <input type="checkbox" checked={on} onChange={(e) => void setWatch(e.target.checked)} />
      <span><b>Downloads automatisch übernehmen</b><small>{on ? `Neue LDT-, IES-, GLDF-, ZPF- und ZIP-Dateien in ${ui.watchDir} kommen sofort in die Bibliothek. Einfach auf der Herstellerseite herunterladen.` : 'Aus: Dateien von Hand hinzufügen oder ins Fenster ziehen.'}</small></span>
    </label>
  );
}
