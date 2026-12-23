export const inBrowser = import.meta.env.MODE === "pages";
export type Origin = "browser" | "example" | "native";
type Listener = () => void;
type Task = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  startSolveTimer: () => void;
  release: () => void;
};
const tasks = new Map<number, Task>();
const listeners = new Set<Listener>();
let worker: Worker | undefined;
let startupTimer: number | undefined;
let next = 0;
let loading = false;
type Progress = { stage: string; policy?: string; done?: number; total?: number };
let status: Progress | undefined;
export function currentProgress() {
  return status;
}
function update(value?: Progress) {
  status = value;
  listeners.forEach((fn) => fn());
}
export function subscribeLoad(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function loadingEngine() {
  return loading;
}
function setLoading(value: boolean) {
  if (!value) window.clearTimeout(startupTimer);
  loading = value;
  update();
}

function shutdown(reason: string) {
  worker?.terminate();
  worker = undefined;
  setLoading(false);
  for (const task of tasks.values()) {
    task.release();
    task.reject(new Error(reason));
  }
  tasks.clear();
}
function startWorker() {
  const thread = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  setLoading(true);
  // First use downloads the runtime. Start the solve deadline only after it is ready.
  startupTimer = window.setTimeout(() => {
    if (thread === worker && loading) shutdown("计算组件加载超时，请检查网络或改用 Windows 免安装版。");
  }, 600_000);
  thread.onmessage = ({ data }) => {
    if (worker !== thread) return;
    if (data.stage) {
      update({ stage: data.stage });
      return;
    }
    if (data.ready) {
      setLoading(false);
      for (const task of tasks.values()) task.startSolveTimer();
      return;
    }
    if (data.fatal) {
      shutdown(data.error);
      return;
    }
    const task = tasks.get(data.id);
    if (!task) return;
    if (data.policy) {
      update({ stage: "求解", policy: data.policy, done: data.done, total: data.total });
      return;
    }
    tasks.delete(data.id);
    task.release();
    if (!tasks.size) update();
    if (data.error) task.reject(new Error(data.error));
    else task.resolve(data.result);
  };
  thread.onerror = () => {
    if (worker === thread) shutdown("浏览器计算组件加载失败，请刷新后重试。");
  };
  return thread;
}
function localCompute(command: string, input: unknown, signal?: AbortSignal) {
  return new Promise<unknown>((resolve, reject) => {
    signal?.throwIfAborted();
    worker ??= startWorker();
    const id = ++next;
    const abort = () => {
      const task = tasks.get(id);
      if (!task) return;
      tasks.delete(id);
      task.release();
      reject(new DOMException("已取消求解", "AbortError"));
      if (!tasks.size) shutdown("已取消");
    };
    let timer: number | undefined;
    const startSolveTimer = () => {
      timer ??= window.setTimeout(() => shutdown("计算超时，请减少产品或缩短规划期。"), 120_000);
    };
    if (!loading) startSolveTimer();
    signal?.addEventListener("abort", abort, { once: true });
    tasks.set(id, {
      resolve,
      reject,
      startSolveTimer,
      release: () => {
        window.clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
      },
    });
    worker.postMessage({
      id,
      base: new URL("runtime/", document.baseURI).href,
      command,
      input: JSON.stringify(input),
    });
  });
}

export async function request<T>(endpoint: string, plan?: unknown, signal?: AbortSignal): Promise<T> {
  if (inBrowser && plan !== undefined) {
    return (await localCompute(endpoint === "refresh" ? "solve" : endpoint, plan, signal)) as T;
  }
  const path = inBrowser
    ? "./" + endpoint + ".json"
    : "/api/" + (endpoint === "refresh" ? "solve?refresh=true" : endpoint);
  const res = await fetch(path, {
    method: plan === undefined ? "GET" : "POST",
    signal,
    body: plan === undefined ? undefined : JSON.stringify(plan),
    headers: plan === undefined ? {} : { "Content-Type": "application/json" },
  }).catch((error) => {
    if (signal?.aborted) throw error;
    throw new Error(
      inBrowser
        ? "无法读取站点数据，请检查网络后重试。"
        : "无法连接计算服务，请确认 QuarterPlan 仍在运行。",
    );
  });
  if (!res.ok)
    throw new Error((await res.json().catch(() => ({}))).detail || "无法取得计算数据，请稍后再试。");
  return res.json();
}
