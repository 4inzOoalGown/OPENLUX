import { calcRoom, type CalcInput } from './engine';

self.onmessage = (e: MessageEvent<{ id: number; input: CalcInput }>) => {
  const { id, input } = e.data;
  try {
    const res = calcRoom(input, (f, msg) => (self as unknown as Worker).postMessage({ id, progress: f, msg }));
    (self as unknown as Worker).postMessage({ id, result: res });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String((err as Error)?.message || err) });
  }
};
