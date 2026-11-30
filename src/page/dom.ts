// Small DOM helpers. Text is always set as text, never parsed as HTML.
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>;
export type Kid = Node | string | number | null | undefined | false | Kid[];

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  const add = (c: Kid): void => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(add); return; }
    el.append(c instanceof Node ? c : String(c));
  };
  kids.forEach(add);
  return el;
}

/** A tappable row; the self-test finds rows by data-test="row". */
export function row(className: string, onTap: () => void, ...kids: Kid[]): HTMLButtonElement {
  return h('button', { class: className, 'data-test': 'row', onclick: onTap }, ...kids);
}
