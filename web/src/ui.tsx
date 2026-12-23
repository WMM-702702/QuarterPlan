import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, CircleHelp, X } from "lucide-react";
import { brandIndex, int, rate, type Workspace } from "./domain";

const onRoute = (fn: () => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};
const route = () => location.hash;
export const useRoute = () => useSyncExternalStore(onRoute, route).split("/");

export function Segment<T extends string | number>({
  value,
  onChange,
  options,
  title,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  title: string;
}) {
  return (
    <div className="seg" role="group" aria-label={title}>
      {options.map(([v, label]) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}
export function Quarters({ w }: { w: Workspace }) {
  return (
    <Segment
      title="当前季度"
      value={w.q}
      onChange={w.setQ}
      options={w.run.periods.map((_, i) => [i, "Q" + (i + 1)])}
    />
  );
}
export function Tip({ text }: { text: string }) {
  return (
    <span className="tip" tabIndex={0} aria-label={text}>
      <CircleHelp size={14} />
      <span role="tooltip">{text}</span>
    </span>
  );
}
export function Change({
  value,
  base,
  isRate = false,
}: {
  value: number | null;
  base: number | null;
  isRate?: boolean;
}) {
  if (base == null || value == null) return <span className="muted">暂无对比</span>;
  const change = value - base;
  if (Math.abs(change) < 0.000001) return <span className="flat">持平</span>;
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  const label = isRate
    ? (Math.abs(change) * 100).toFixed(1) + " 个百分点"
    : base <= 0
      ? int(Math.abs(change)) + " 元"
      : rate(Math.abs(change / base));
  return (
    <span className={change > 0 ? "positive delta" : "negative delta"}>
      <Icon size={15} strokeWidth={2.25} />
      {label}
    </span>
  );
}
export function ProductTag({ name, index }: { name: string; index: number }) {
  return (
    <span className="product">
      <span className={"art shade-" + brandIndex(name, index)}>
        <img width="34" height="34" alt="" src={"./band" + brandIndex(name, index) + ".webp"} />
      </span>
      <strong>{name}</strong>
    </span>
  );
}
export function Popover({
  label,
  children,
  title,
  className = "",
}: {
  label: ReactNode;
  children: ReactNode;
  title: string;
  className?: string;
}) {
  const [show, setShow] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setShow(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShow(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  return (
    <div className={"pop " + className} ref={root}>
      <button
        type="button"
        className="pop-trigger"
        onClick={() => setShow(!show)}
        aria-expanded={show}
        aria-label={title}
      >
        {label}
        <ChevronDown size={15} />
      </button>
      {show && (
        <div className="pop-body" onClick={() => setShow(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
export function Pick({ yes }: { yes: boolean }) {
  return yes ? <Check className="positive" size={16} /> : null;
}
export function Sheet({
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    document.body.classList.add("has-dialog");
    return () => {
      el.close();
      document.body.classList.remove("has-dialog");
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={wide ? "wide" : ""}
      aria-label={title}
      onClick={(e) => {
        if (e.target === dialog.current && e.clientX < e.currentTarget.getBoundingClientRect().left)
          onClose();
      }}
    >
      <div className="sheet-head">
        <h2>{title}</h2>
        <button type="button" className="icon" title="关闭" aria-label="关闭" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
      {footer && <div className="sheet-foot">{footer}</div>}
    </dialog>
  );
}
export function Numeric({
  value,
  set,
  label,
  min = 0,
  max = 100000000,
}: {
  value: number;
  set: (n: number) => void;
  label: string;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      value={Number.isNaN(value) ? "" : value}
      min={min}
      max={max}
      step="1"
      required
      onChange={(e) => set(e.target.valueAsNumber)}
    />
  );
}
export function Mark({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return (
    <span className={"mark" + (warning ? " warning" : "")}>
      <i />
      {children}
    </span>
  );
}
