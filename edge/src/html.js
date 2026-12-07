// The one way a page is made: `html` writes a fragment of markup, and every value put into it is
// text. A value becomes markup only when it is itself a fragment that `html` wrote; there is no
// other way to make one, and no way to mark a text as safe. Escaping is Django's: & < > " ' become
// &amp; &lt; &gt; &quot; &#x27;.
//
//     html`<p class="sx-note">${problem}</p>`        // problem is text: shown as text
//     html`<ol>${items.map((item) => html`<li>${item.text}</li>`)}</ol>`  // fragments, and lists of them
//
// A value that is null or undefined is written as nothing; false is nothing too, so that
// `${condition && html`...`}` reads as Django's {% if %}. Everything else is written as String(value).

const MADE = new WeakSet(); // every fragment html`` wrote, and nothing else

class Fragment {
  #text;
  constructor(text) {
    this.#text = text;
  }
  get text() {
    return this.#text;
  }
  toString() {
    return this.#text;
  }
}

function made(value) {
  return typeof value === "object" && value !== null && MADE.has(value);
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };
const SPECIAL = /[&<>"']/g;
const ANY = /[&<>"']/;

export function escape(value) {
  const text = String(value);
  return ANY.test(text) ? text.replace(SPECIAL, (char) => ESCAPES[char]) : text;
}

function written(value) {
  if (value === null || value === undefined || value === false) return "";
  if (made(value)) return value.text;
  if (Array.isArray(value)) return value.map(written).join("");
  return escape(value);
}

export function html(strings, ...values) {
  let text = strings[0];
  for (let at = 0; at < values.length; at++) text += written(values[at]) + strings[at + 1];
  const fragment = new Fragment(text);
  MADE.add(fragment);
  return fragment;
}

export function isFragment(value) {
  return made(value);
}

// The text of a whole page or fragment, for a response.
export function page(fragment) {
  if (!made(fragment)) throw new TypeError("a page is a fragment that html`` wrote");
  return fragment.text;
}
