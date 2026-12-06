import type { CalcInput } from './engine';
import type { RoomResult } from '../types';

let seq = 0;

/** Runs one room calculation in its own worker so several rooms can run in parallel. */
export function runCalc(input: CalcInput, onProgress?: (f: number, msg: string) => void): Promise<RoomResult> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const id = ++seq;
    w.onmessage = (e) => {
      const d = e.data;
      if (d.id !== id) return;
      if (d.progress != null) { onProgress?.(d.progress, d.msg); return; }
      w.terminate();
      if (d.error) reject(new Error(d.error)); else resolve(d.result as RoomResult);
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'Worker-Fehler')); };
    w.postMessage({ id, input });
  });
}
