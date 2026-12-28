/** Enough of an element for the box and its list. */
export function fakeElement() {
  const attributes = {};
  return Object.assign(new EventTarget(), {
    value: '',
    hidden: true,
    textContent: '',
    children: [],
    replaceChildren(...rows) {
      this.children = rows;
    },
    setAttribute: (name, value) => (attributes[name] = value),
    getAttribute: (name) => attributes[name] ?? null,
    removeAttribute: (name) => delete attributes[name],
  });
}
