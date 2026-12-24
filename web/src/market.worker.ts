import { defend, type Position } from "./market";

self.onmessage = ({ data }: { data: Position }) => {
  try {
    const result = defend(data, (row) => self.postMessage({ row }));
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: true });
  }
};
