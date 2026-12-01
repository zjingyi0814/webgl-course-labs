export const panel = document.querySelector('#controls');
export const view = document.querySelector('#view');
export const hud = document.querySelector('#hud');
export const hint = document.querySelector('#hint');
let group = panel;
let actions;

function add(tag, parent, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}
export function section(title) {
  group = add('section', panel);
  group.className = 'control-section';
  add('h3', group, title);
  actions = null;
  return group;
}
export function note(text) {
  actions = null;
  const element = add('p', group, text);
  element.className = 'section-note';
  return element;
}
export function button(label, action) {
  if (!actions) {
    actions = add('div', group);
    actions.className = 'actions';
  }
  const element = add('button', actions, label);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}
function field(label) {
  actions = null;
  const row = add('label', group);
  row.className = 'field';
  add('span', row, label);
  return row;
}
export function select(label, choices, change) {
  const element = add('select', field(label));
  element.setAttribute('aria-label', label);
  for (const [value, text] of choices) add('option', element, text).value = value;
  element.onchange = () => change(element.value);
  return element;
}
export function control(label, type, value, change, limits = {}) {
  const row = field(label);
  const input = add('input', row);
  input.type = type;
  input.setAttribute('aria-label', label);
  Object.assign(input, limits);
  const output = type === 'range' ? add('output', row) : null;
  const updateRange = () => {
    if (!output) return;
    output.value = input.value;
    const fill = 100 * (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
    input.style.setProperty('--fill', fill + '%');
  };
  const set = value => {
    if (type === 'checkbox') input.checked = value;
    else input.value = value;
    updateRange();
  };
  set(value);
  input.oninput = () => {
    updateRange();
    change(type === 'checkbox' ? input.checked : output ? Number(input.value) : input.value);
  };
  return {input, set};
}
export const range = (label, value, min, max, step, onChange) =>
  control(label, 'range', value, onChange, {min, max, step});
export const check = (label, value, onChange) => control(label, 'checkbox', value, onChange);

let previousHud = '';
export function setHud(labels, split = false) {
  const signature = JSON.stringify([labels, split]);
  if (signature === previousHud) return;
  previousHud = signature;
  view.dataset.split = String(split);
  hud.replaceChildren(...labels.map((label, i) => {
    const element = document.createElement('span');
    element.textContent = label;
    element.className = split && i === 1 ? 'hud-chip split' : 'hud-chip';
    return element;
  }));
}

const metrics = document.querySelector('#metrics');
const bootCover=document.querySelector('#boot-cover');
export function revealScene() {
  if(!bootCover||bootCover.hidden)return;
  bootCover.hidden=true;
  view.setAttribute('aria-busy','false');
}
const entries = [];
export function setMetrics(rows) {
  rows.forEach(([label, value], i) => {
    if (!entries[i]) {
      const block = add('div', metrics);
      block.className = 'metric';
      entries[i] = [add('dt', block), add('dd', block)];
    }
    const [term, detail] = entries[i];
    if (term.textContent !== label) term.textContent = label;
    if (detail.textContent !== value) detail.textContent = value;
  });
}
export function enableTabs(labels) {
  const sections = [...panel.querySelectorAll('.control-section')];
  const bar = document.createElement('div');
  bar.className = 'section-tabs';
  bar.setAttribute('role','tablist');
  panel.prepend(bar);
  const tabs = labels.map((label, i) => {
    const tab = add('button',bar,label);
    tab.type='button';
    tab.setAttribute('role','tab');
    tab.id='tab-'+i;
    tab.setAttribute('aria-controls','section-'+i);
    sections[i].id='section-'+i;
    sections[i].setAttribute('role','tabpanel');
    sections[i].setAttribute('aria-labelledby',tab.id);
    tab.onclick=()=>activate(i);
    return tab;
  });
  function activate(index) {
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index));
      tab.tabIndex=i===index?0:-1;
      sections[i].hidden=i!==index;
    });
  }
  bar.addEventListener('keydown',event=>{
    const current=tabs.indexOf(event.target);
    if(current<0||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const index=event.key==='Home'?0:event.key==='End'?tabs.length-1:
      (current+(event.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
    activate(index);
    tabs[index].focus();
  });
  panel.classList.add('tabbed');
  activate(0);
  return activate;
}
