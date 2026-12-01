export const panel = document.querySelector('#controls');
export const view = document.querySelector('#view');
export const hud = document.querySelector('#hud');
export const hint = document.querySelector('#hint');

function add(tag, parent, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}
export function section(title) { add('h2', panel, title); }
export function button(label, action) {
  const element = add('button', panel, label);
  element.addEventListener('click', action);
  return element;
}
export function select(label, choices, change) {
  const element = add('select', add('label', panel, label));
  element.setAttribute('aria-label', label);
  for (const [value, text] of choices) add('option', element, text).value = value;
  element.onchange = () => change(element.value);
  return element;
}
export function control(label, type, value, change, limits = {}) {
  const row = add('label', panel, label);
  const input = add('input', row);
  input.type = type;
  input.setAttribute('aria-label', label);
  Object.assign(input, limits);
  const output = type === 'range' ? add('output', row) : null;
  const set = value => {
    if (type === 'checkbox') input.checked = value;
    else input.value = value;
    if (output) output.value = input.value;
  };
  set(value);
  input.oninput = () => {
    if (output) output.value = input.value;
    change(type === 'checkbox' ? input.checked : output ? Number(input.value) : input.value);
  };
  return {input, set};
}
export const range = (label, value, min, max, step, onChange) =>
  control(label, 'range', value, onChange, {min, max, step});
export const check = (label, value, onChange) => control(label, 'checkbox', value, onChange);
