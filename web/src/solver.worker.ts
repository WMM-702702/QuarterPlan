// Keep CPython and the solver on a separate thread. User values only cross as JSON.
type Handler = (
  command: string,
  input: string,
  progress: (policy: string, done: number, total: number) => void,
) => string;
type Engine = {
  loadPackage(packages: string[]): Promise<void>;
  unpackArchive(data: Uint8Array, format: string): void;
  runPythonAsync(script: string): Promise<Handler>;
};
type Importer = { loadPyodide(config: { indexURL: string }): Promise<Engine> };
let ready: Promise<Handler> | null = null;

async function startupError(base: string) {
  // Only probe the host after a failed import. Some Windows servers label .mjs as plain text.
  const response = await fetch(new URL("pyodide.mjs", base), {
    method: "HEAD",
    signal: AbortSignal.timeout(2500),
  }).catch(() => null);
  const type = response?.headers.get("content-type")?.split(";")[0].trim();
  if (response?.ok && type && !/javascript|ecmascript/i.test(type)) {
    return (
      "网站把 .mjs 文件当成了 " +
      type +
      "，无法启动计算。请在解压目录运行 python preview.py，或让网站按 text/javascript 提供 .mjs 文件。"
    );
  }
  return "无法载入本地计算组件，请检查网络后重试。已载入的案例仍可查看。";
}

async function boot(base: string) {
  self.postMessage({ stage: "启动浏览器内的 Python 环境" });
  const url = new URL("pyodide.mjs", base).href;
  const runtime: Importer = await import(/* @vite-ignore */ url);
  const engine = await runtime.loadPyodide({ indexURL: base });
  self.postMessage({ stage: "加载 HiGHS 求解器和经营模型" });
  const [zip] = await Promise.all([
    fetch(new URL("quarterplan.zip", base)).then((r) => {
      if (!r.ok) throw new Error("模型加载失败");
      return r.arrayBuffer();
    }),
    engine.loadPackage(["pydantic", "highspy"]),
  ]);
  self.postMessage({ stage: "初始化计算环境" });
  engine.unpackArchive(new Uint8Array(zip), "zip");
  const handler = await engine.runPythonAsync("from quarterplan.browser import handle\nhandle");
  self.postMessage({ ready: true });
  return handler;
}
self.onmessage = async ({
  data: { id, base, command, input },
}: MessageEvent<{ id: number; base: string; command: string; input: string }>) => {
  let handler: Handler;
  try {
    ready ??= boot(base);
    handler = await ready;
  } catch (error) {
    console.error("Browser engine initialization failed", error);
    self.postMessage({
      id,
      error: await startupError(base),
      fatal: true,
    });
    return;
  }
  try {
    const progress = (policy: string, done: number, total: number) =>
      self.postMessage({ id, policy, done, total });
    const response: { result?: unknown; error?: string } = JSON.parse(handler(command, input, progress));
    self.postMessage({ id, ...response });
  } catch (error) {
    console.error("Browser solve error", error);
    self.postMessage({ id, error: "本次求解未完成，请缩短前瞻期或减少产品数。" });
  }
};
export {};
