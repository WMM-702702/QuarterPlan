import { useEffect, useState } from "react";
import { CircleCheck, CloudDownload, LoaderCircle, Trash2 } from "lucide-react";

const scope = new URL("./", document.baseURI).href;
const script = new URL("qp-offline.js", scope).href;
const prefix = "quarterplan:" + scope + "|";
const supported = window.isSecureContext && "serviceWorker" in navigator && "caches" in window;

type Status = "loading" | "available" | "installing" | "ready" | "removing" | "error";
type Release = { id: string; bytes: number };

async function registration() {
  const r = await navigator.serviceWorker.getRegistration(scope);
  if (!r || r.scope !== scope) return;
  if ([r.active, r.installing, r.waiting].some((w) => w && w.scriptURL !== script))
    throw Error("当前网址已有其他离线应用，请使用单独的站点目录。");
  return r;
}

async function installed(meta: Release) {
  const r = await registration();
  if (!r?.active) return false;
  const cacheName = prefix + meta.id;
  return Boolean(await caches.match(scope + "offline.json", { cacheName }));
}

function activate(candidate: ServiceWorker) {
  return new Promise<void>((resolve, reject) => {
    const update = () => {
      if (candidate.state !== "activated" && candidate.state !== "redundant") return;
      candidate.removeEventListener("statechange", update);
      if (candidate.state === "activated") resolve();
      else reject(Error("有文件未完整下载。请检查网络和可用存储后重试。"));
    };
    candidate.addEventListener("statechange", update);
    update();
  });
}

export function Offline() {
  const [meta, setMeta] = useState<Release>();
  const [status, set] = useState<Status>("loading");
  const [progress, update] = useState<{ done: number; total: number }>();
  const [error, fail] = useState("");
  useEffect(() => {
    if (!supported) return;
    let active = true;
    const message = (event: MessageEvent) => {
      const msg = event.data;
      if (msg?.type === "qp-cache" && (event.source as ServiceWorker)?.scriptURL === script) update(msg);
    };
    navigator.serviceWorker.addEventListener("message", message);
    void (async () => {
      try {
        const response = await fetch("./offline.json");
        if (!response.ok) throw Error();
        const data: Release = await response.json();
        const ready = await installed(data);
        const pending = (await registration())?.installing;
        if (!active) return;
        setMeta(data);
        set(ready ? "ready" : pending ? "installing" : "available");
        if (pending && !ready) {
          await activate(pending);
          if (active) set("ready");
        }
      } catch {
        if (active) {
          set("error");
          fail("暂时无法读取离线包，请检查网络和浏览器存储权限。");
        }
      }
    })();
    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener("message", message);
    };
  }, []);
  if (!supported) return null;
  const action = async () => {
    if (!meta) return;
    fail("");
    update(undefined);
    const remove = status === "ready";
    set(remove ? "removing" : "installing");
    try {
      const existing = await registration();
      if (remove) {
        await existing?.unregister();
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith(prefix)).map((k) => caches.delete(k)));
        set("available");
        return;
      }
      if (existing?.active && !(await installed(meta))) await existing.unregister();
      const r = await navigator.serviceWorker.register(script, { scope, updateViaCache: "none" });
      const current = r.installing ?? r.active;
      if (!current) throw Error();
      await activate(current);
      if (!(await installed(meta))) throw Error();
      set("ready");
    } catch (e) {
      set(remove ? "ready" : "error");
      fail(
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
          ? e.message
          : "离线包未就绪，请检查网络或存储空间后重试。",
      );
    }
  };
  const waiting = status === "installing" || status === "removing";
  return (
    <section className="offline-install">
      <h3>离线练习</h3>
      <div className="offline-actions">
        {status === "ready" ? (
          <span className="positive">
            <CircleCheck size={15} />
            已可离线使用
          </span>
        ) : (
          <span>
            {meta
              ? "计算程序、练习和公开数据 · " + (meta.bytes / 1048576).toFixed(1) + " MB"
              : "离线资源"}
          </span>
        )}
        {meta && (
          <button className="btn compact" type="button" disabled={waiting} onClick={() => void action()}>
            {waiting ? (
              <LoaderCircle size={15} className="spin" />
            ) : status === "ready" ? (
              <Trash2 size={15} />
            ) : (
              <CloudDownload size={15} />
            )}
            {status === "installing"
              ? "正在保存"
              : status === "removing"
                ? "正在移除"
                : status === "ready"
                  ? "移除离线包"
                  : "保存离线包"}
          </button>
        )}
      </div>
      {status === "installing" && (
        <progress aria-label="正在保存离线文件" value={progress?.done} max={progress?.total} />
      )}
      {status === "ready" && <p>同一浏览器可断网重开本页。移除离线包会保留你的方案。</p>}
      {error && (
        <p className="negative" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
