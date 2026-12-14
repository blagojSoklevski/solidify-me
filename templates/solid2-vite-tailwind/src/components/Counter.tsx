/* @jsxImportSource @solidjs/web */
import { createSignal, createEffect, onCleanup, onSettled } from "solid-js";

export interface CounterProps {
  initial?: number;
}

export function Counter(props: CounterProps) {
  const [count, setCount] = createSignal(props.initial ?? 0);
  const [label, setLabel] = createSignal("idle");

  // Solid 2.0 two-step effect: compute reads signals, apply performs side effects
  createEffect(
    () => count(),
    (value) => {
      setLabel(value === 0 ? "idle" : `count=${value}`);
    },
  );

  onSettled(() => {
    document.title = `Count ${count()}`;
  });

  onCleanup(() => {
    document.title = "Solid 2.0 App";
  });

  return (
    <div class="flex items-center gap-3 rounded-lg border border-slate-200 bg-white/80 px-4 py-3 shadow-sm">
      <button
        type="button"
        class="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500"
        onClick={() => setCount((c) => c + 1)}
      >
        Increment
      </button>
      <span class={{ "font-mono text-slate-800": true }}>{label()}</span>
    </div>
  );
}
