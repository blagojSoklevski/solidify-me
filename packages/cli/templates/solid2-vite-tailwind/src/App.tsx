/* @jsxImportSource @solidjs/web */
import { createSignal, For, Show } from "solid-js";
import { Counter } from "./components/Counter";

export function App() {
  const [items, setItems] = createSignal<string[]>(["Solid 2.0", "Vite", "Tailwind"]);
  const [showList, setShowList] = createSignal(true);

  return (
    <main class="mx-auto flex min-h-screen max-w-2xl flex-col gap-8 px-6 py-16">
      <header class="space-y-2">
        <p class="text-sm font-medium tracking-wide text-slate-500">solidify-me template</p>
        <h1 class="text-4xl font-semibold tracking-tight text-slate-900">
          Solid 2.0 starter
        </h1>
        <p class="text-slate-600">
          Pre-configured with @solidjs/vite-plugin, jsxImportSource @solidjs/web,
          Tailwind v4, eslint-plugin-solid v2-strict, and @solidjs/diagnostics.
        </p>
      </header>

      <Counter />

      <section class="space-y-3">
        <button
          type="button"
          class="rounded-md bg-slate-900 px-3 py-2 text-sm text-white hover:bg-slate-800"
          onClick={() => setShowList((v) => !v)}
        >
          Toggle stack
        </button>
        <Show when={showList()}>
          <ul class="list-disc space-y-1 pl-5 text-slate-700">
            <For each={items()} keyed={false}>
              {(item) => <li>{item}</li>}
            </For>
          </ul>
        </Show>
        <button
          type="button"
          class="text-sm text-blue-700 underline"
          onClick={() => setItems((prev) => [...prev, `Item ${prev.length + 1}`])}
        >
          Add item
        </button>
      </section>
    </main>
  );
}
