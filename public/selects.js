import { iconMarkup } from './icons.js';

const controls = new WeakMap();
let active = null;
let sequence = 0;
let observer;

function accessibleName(select) {
  const name = select.getAttribute('aria-label');
  if (name && !name.startsWith('data-')) return name;
  if (name) return name;
  return [...(select.labels || [])].map(label => {
    const text = label.cloneNode(true);
    text.querySelectorAll('select,.choice').forEach(node => node.remove());
    return text.textContent.trim();
  }).filter(Boolean).join('، ') || 'انتخاب گزینه';
}

function place({button, list}) {
  if (list.hidden) return;
  const rect = button.getBoundingClientRect();
  const gap = 7;
  const margin = 12;
  const viewport = document.documentElement.clientWidth;
  const width = Math.min(Math.max(rect.width, 176), viewport - margin * 2);
  const below = innerHeight - rect.bottom - margin - gap;
  const above = rect.top - margin - gap;
  const opensUp = below < 180 && above > below;
  list.style.width = width + 'px';
  list.style.maxHeight = Math.max(44, Math.min(288, opensUp ? above : below)) + 'px';
  const direction = getComputedStyle(button).direction;
  const anchor = direction === 'rtl' ? rect.right - width : rect.left;
  list.dir = direction;
  list.style.left = Math.max(margin, Math.min(anchor, viewport - width - margin)) + 'px';
  list.style.top = (opensUp ? Math.max(margin, rect.top - gap - list.offsetHeight) : rect.bottom + gap) + 'px';
}

function close(refocus = false) {
  if (!active) return;
  const control = active;
  active = null;
  const {button, list} = control;
  if (list.hidePopover && list.matches(':popover-open')) list.hidePopover();
  list.hidden = true;
  delete list.dataset.open;
  control.root.append(list);
  list.style.left = list.style.top = list.style.width = list.style.maxHeight = list.style.zIndex = '';
  button.setAttribute('aria-expanded','false');
  button.removeAttribute('aria-activedescendant');
  if (refocus && button.isConnected) button.focus({preventScroll:true});
}

function optionRows(control) {
  return [...control.list.children].filter(node => node.dataset.index !== undefined && node.getAttribute('aria-disabled') !== 'true');
}
function highlight(control, row) {
  const previous = control.list.querySelector('.highlight');
  previous?.classList.remove('highlight');
  if (!row) { control.button.removeAttribute('aria-activedescendant'); return; }
  row.classList.add('highlight');
  control.button.setAttribute('aria-activedescendant', row.id);
  const menu = control.list.getBoundingClientRect();
  const rect = row.getBoundingClientRect();
  if (rect.top < menu.top) control.list.scrollTop -= menu.top - rect.top;
  if (rect.bottom > menu.bottom) control.list.scrollTop += rect.bottom - menu.bottom;
}

function open(control, direction = 1) {
  const topLayer = [...document.querySelectorAll('dialog[open]')].find(dialog => dialog.matches(':modal'));
  if (control.button.disabled) return;
  close();
  active = control;
  const {button, list} = control;
  button.focus({preventScroll:true});
  button.setAttribute('aria-expanded','true');
  (topLayer || document.body).append(list);
  list.hidden = false;
  if (list.showPopover) list.showPopover();
  list.style.zIndex = topLayer ? '2147483000' : '';
  place(control);
  list.dataset.open = 'true';
  const rows = optionRows(control);
  highlight(control, rows.find(row=>row.getAttribute('aria-selected')==='true') || rows[direction<0 ? rows.length-1 : 0]);
}

function choose(control, row) {
  if (!row || row.getAttribute('aria-disabled')==='true') return;
  const {select} = control;
  const old = select.selectedIndex;
  select.selectedIndex = Number(row.dataset.index);
  sync(control);
  close(true);
  if (old !== select.selectedIndex) {
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
}

function sync(control) {
  const {select, button, value, list} = control;
  const selected = select.selectedOptions[0];
  const name = accessibleName(select);
  value.textContent = selected?.label || 'گزینه‌ای موجود نیست';
  button.setAttribute('aria-label', name+'، '+value.textContent);
  list.setAttribute('aria-label',name);
  control.root.hidden = select.hidden;
  const options = [...select.options].flatMap((option,index)=>{
    if (option.hidden || (option.parentElement.tagName==='OPTGROUP' && option.parentElement.hidden)) return [];
    const row=document.createElement('span');
    row.id=list.id+'-'+index;
    row.className='choice-option';
    row.setAttribute('role','option');
    row.dataset.index=index;
    row.setAttribute('aria-selected',String(option.selected));
    if(option.disabled || (option.parentElement.tagName==='OPTGROUP' && option.parentElement.disabled))row.setAttribute('aria-disabled','true');
    const label = document.createElement('span');
    label.className = 'choice-label';
    label.textContent = option.label;
    const check = document.createElement('span');
    check.className = 'choice-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = iconMarkup('check');
    row.append(label, check);
    if (option.lang) row.lang = option.lang;
    return [row];
  });
  list.replaceChildren(...options);
  button.disabled = select.matches(':disabled') || !optionRows(control).length;
  if(active===control){
    if(button.disabled) { close(); return; }
    place(control);
    const rows=optionRows(control);
    highlight(control, rows.find(row=>row.getAttribute('aria-selected')==='true') || rows[0]);
  }
}

function init(select) {
  if (select.multiple || select.size>1 || controls.has(select)) return;
  const root=document.createElement('span');
  root.className='choice';
  const button=document.createElement('button');
  button.type='button';
  button.className='choice-trigger';
  button.setAttribute('role','combobox');
  button.setAttribute('aria-haspopup','listbox');
  button.setAttribute('aria-expanded','false');
  const value=document.createElement('span');
  value.className='choice-value';
  const list=document.createElement('span');
  list.id='choice-'+(++sequence);
  list.className='choice-menu';
  list.hidden=true;
  list.setAttribute('role','listbox');
  if(list.showPopover)list.setAttribute('popover','manual');
  button.setAttribute('aria-controls',list.id);
  const chevron = document.createElement('span');
  chevron.className = 'choice-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.innerHTML = iconMarkup('chevron-down');
  button.append(value, chevron);
  root.append(button,list);
  const control={select,root,button,value,list};
  controls.set(select,control);
  select.classList.add('native-choice');
  select.setAttribute('aria-hidden','true');
  select.tabIndex=-1;
  select.after(root);
  sync(control);
  select.addEventListener('change',()=>sync(control));
  select.addEventListener('focus',()=>button.focus());
  button.addEventListener('click',event=>{
    event.preventDefault();
    if(active===control)close();else open(control);
  });
  list.addEventListener('pointerdown',event=>event.preventDefault());
  list.addEventListener('click',event=>{
    event.preventDefault();
    choose(control,event.target.closest('.choice-option'));
  });
  button.addEventListener('blur',()=>{if(active===control)close();});
  let typed='', lastTyped=0;
  button.addEventListener('keydown',event=>{
    const {key}=event;
    if(key==='Escape' && active===control){
      event.preventDefault();event.stopPropagation();close(true);return;
    }
    if(key==='Tab'){if(active===control)close();return;}
    const printable=key.length===1 && key!==' ' && !event.altKey && !event.ctrlKey && !event.metaKey;
    if(!printable && !['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(key))return;
    event.preventDefault();
    if(active!==control){
      open(control,key==='ArrowUp'?-1:1);
      if(!printable && !['Home','End'].includes(key))return;
    }
    const rows=optionRows(control);
    const current=list.querySelector('.highlight'), index=rows.indexOf(current);
    if(key==='Enter' || key===' '){choose(control,current);return;}
    if(printable){
      const now=Date.now();
      typed=(now-lastTyped<650?typed:'')+key.toLocaleLowerCase('fa');
      lastTyped=now;
      const match=rows.find(row=>row.textContent.toLocaleLowerCase('fa').startsWith(typed));
      if(match)highlight(control,match);
      return;
    }
    const next=key==='Home'?0:key==='End'?rows.length-1:key==='ArrowUp'?Math.max(0,index-1):Math.min(rows.length-1,index+1);
    highlight(control,rows[next]);
  });
}

export function syncChoices(scope=document) {
  if (active && !active.button.isConnected) close();
  const selects=scope instanceof HTMLSelectElement ? [scope] : scope.querySelectorAll('select');
  for (const select of selects) {
    if (controls.has(select)) sync(controls.get(select));
    else init(select);
  }
}

export function startChoices() {
  syncChoices();
  if(observer)return;
  observer=new MutationObserver(records=>{
    const updated=new Set();
    for(const record of records){
      if(record.target instanceof Element){
        const select=record.target.closest('select');
        if(select)updated.add(select);
        if(record.type==='attributes' && record.target instanceof HTMLFieldSetElement)record.target.querySelectorAll('select').forEach(x=>updated.add(x));
      }
      for(const node of record.addedNodes){
        if(node instanceof HTMLSelectElement)updated.add(node);
        else if(node instanceof Element && !node.closest('.choice'))node.querySelectorAll('select').forEach(x=>updated.add(x));
      }
    }
    if(active && !active.button.isConnected)close();
    for(const select of updated)if(select.isConnected)syncChoices(select);
  });
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected','hidden','label']});
  document.addEventListener('pointerdown',event=>{
    if(active && !active.root.contains(event.target) && !active.list.contains(event.target))close();
  });
  document.addEventListener('reset',event=>queueMicrotask(()=>syncChoices(event.target)));
  window.addEventListener('resize',()=>{if(active)place(active);});
  window.addEventListener('scroll',event=>{
    if(active && event.target!==active.list){
      const rect=active.button.getBoundingClientRect();
      if(rect.bottom<0 || rect.top>innerHeight)close();else place(active);
    }
  },true);
}
