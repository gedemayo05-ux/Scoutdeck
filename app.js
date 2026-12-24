'use strict';
const $ = id => document.getElementById(id);
const dialog = document.querySelector('dialog');
const icons = {
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  list:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  chart:'M5 20V11M12 20V4M19 20V8',
  tune:'M3 7h4m6 0h8M3 17h10m6 0h2M13 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M19 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  database:'M3 6a9 4 0 1 0 18 0 9 4 0 1 0-18 0v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0',
  down:'M6 9l6 6 6-6',close:'M6 6l12 12M6 18L18 6',
  clipboard:'M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6M9 16h4',
  plus:'M5 12h14M12 5v14',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  check:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7'
};
document.querySelectorAll('i').forEach(i=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',icons[i.dataset.icon]);
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('fill','none');
  svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-width','2');
  svg.setAttribute('stroke-linecap','round');
  svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');
  svg.append(path);
  i.append(svg);
});
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if (text!==undefined) node.textContent=text;
  if (cls) node.className=cls;
  return node;
}
function button(text,action,cls) {
  const b=el('button',text,cls);
  b.type='button';
  b.onclick=action;
  return b;
}
let db=Scout.fresh(), raw=null, editing=null, avg=false, timer, memory=false, damaged=false;
function warn(msg) {
  $('warning').hidden=false;
  $('warning').textContent=msg;
}
try {
  raw=localStorage.getItem(Scout.key);
  if (raw!==null) db=Scout.migrate(JSON.parse(raw));
  else {
    // Some private modes allow reads but reject even the first write.
    const probe=Scout.key+'.probe.'+Date.now();
    localStorage.setItem(probe,'1');
    localStorage.removeItem(probe);
  }
} catch {
  memory=true;
  damaged=raw!==null;
  $('storage').textContent='Memory only';
  warn('Storage blocked or invalid. This session is temporary. Saved browser data will stay untouched. Download JSON before leaving.');
}
function toast(msg) {
  clearTimeout(timer);
  $('status').textContent=msg;
  timer=setTimeout(()=>$('status').textContent='',3200);
}
function commit(next) {
  Scout.validate(next);
  if (new Blob([JSON.stringify(next)]).size>16*1024*1024) throw new Error("This would exceed the 16 MiB backup limit. Export and archive older matches first.");
  if (!memory) {
    try { raw=Scout.commit(localStorage,raw,next); }
    catch(e) {
      if (e.name==='Error') throw e;
      throw new Error('Could not save. Browser storage is full or disabled. Download a JSON backup before freeing space.');
    }
  }
  db=next;
}
function display(v) {
  return typeof v==='boolean'?(v?'Yes':'No'):v??'—';
}
function controls(values=db.metrics.map(f=>f.type==='counter'?0:null)) {
  const root=$('values'), history=$('history');
  root.replaceChildren();
  history.replaceChildren();
  const sections=new Map();
  db.metrics.forEach((f,i)=>{
    const value=values[i];
    if (f.archived) {
      if (value!==null) history.append(el('p',Scout.fieldName(f,i)+' · '+display(value)));
      return;
    }
    if (!sections.has(f.section)) {
      const group=el('fieldset');
      group.append(el('legend',f.section));
      sections.set(f.section,group);
      root.append(group);
    }
    const line=el('div',undefined,'metric '+f.type), label=el('label',f.name);
    const input=el(f.type==='text'?'textarea':['choice','boolean'].includes(f.type)?'select':'input');
    label.htmlFor=input.id='metric'+i;
    line.append(label);
    if (f.type==='text') {
      input.maxLength=500;
      input.rows=2;
      input.placeholder='Add observation…';
    } else if (input.tagName==='SELECT') {
      input.add(new Option('Unobserved',''));
      const options=f.type==='boolean'?['true','false']:f.options;
      for (const o of options) input.add(new Option(f.type==='boolean'?(o==='true'?'Yes':'No'):o,o));
    } else {
      Object.assign(input,{type:'number',min:'-1000000000',max:'1000000000',step:'any',placeholder:'—'});
    }
    input.value=value??'';
    input.dataset.initial=input.value;
    if (f.type==='counter') {
      const group=el('div',undefined,'step');
      function step(delta) {
        const b=button(delta>0?'+':'−',()=>{
          const v=(input.valueAsNumber||0)+delta;
          if (Math.abs(v)<=1e9) input.value=Number(v.toPrecision(15));
        });
        b.setAttribute('aria-label',(delta>0?'Increase ':'Decrease ')+f.name);
        return b;
      }
      group.append(step(-1),input,step(1));
      line.append(group);
    } else line.append(input);
    sections.get(f.section).append(line);
  });
  history.hidden=!history.childElementCount;
  if (!history.hidden) history.prepend(el('strong','Archived answers · kept with this match'));
}
function readValue(f,i) {
  if (f.archived) return editing?.values[i]??null;
  const input=$('metric'+i);
  if (!input.value.trim()) return null;
  if (f.type==='boolean') return input.value==='true';
  return input.type==='number'?input.valueAsNumber:input.value;
}
function reset(keepEvent=true) {
  const event=keepEvent?$('event').value.trim():'';
  $('entry').reset();
  $('event').value=event;
  editing=null;
  $('cancel').hidden=true;
  $('mode').textContent='New match';
  $('submitLabel').textContent='Save match';
  $('error').textContent='';
  controls();
}
function draft() {
  return editing || $('match').value || $('team').value || $('notes').value ||
    [...$('values').querySelectorAll('input,textarea,select')].some(i=>i.value!==i.dataset.initial);
}
function edit(m) {
  if (draft() && !confirm('Discard the current entry and edit this match?')) return;
  reset();
  editing=m;
  $('cancel').hidden=false;
  $('mode').textContent='Edit match';
  $('submitLabel').textContent='Save changes';
  for (const k of ['event','team','match','notes']) $(k).value=m[k];
  view("scout");
  controls(m.values);
  $('event').focus();
}
$('cancel').onclick=()=>reset();
$('entry').onsubmit=e=>{
  e.preventDefault();
  try {
    const m={event:$('event').value.trim(),match:$('match').value.trim(),team:$('team').valueAsNumber,
      notes:$('notes').value,values:db.metrics.map(readValue)};
    const matches=editing?db.matches.map(old=>old===editing?m:old):[...db.matches,m];
    commit({...db,matches});
    toast(memory?'Saved in memory only':editing?'Match updated':'Saved on this device');
    reset();
    $('query').value='';
    if ($('filter').value && $('filter').value!==m.event) $('filter').value='';
    render();
    $('match').focus();
  } catch(e) { $('error').textContent=e.message; }
};
function remove(m) {
  if (!confirm('Delete team '+m.team+' • '+m.match+' at '+m.event+'? This cannot be undone.')) return;
  try {
    commit({...db,matches:db.matches.filter(old=>old!==m)});
    if (editing===m) reset();
    render();
    toast('Match deleted');
  } catch(e) {warn(e.message);}
}
function record(m) {
  const article=el('article',undefined,'record'),row=el('div',undefined,'row'),info=el('div'),buttons=el('div',undefined,'buttons');
  info.append(el('strong','Team '+m.team+' · '+m.match),el('small',m.event));
  buttons.append(button('Edit',()=>edit(m)),button('Delete',()=>remove(m),'danger'));
  row.append(info,buttons);
  const stats=el('div',undefined,'stats');
  db.metrics.forEach((f,i)=>{
    if (f.archived && m.values[i]===null) return;
    const name=Scout.fieldName(f,i);
    const span=el('span',name+' ');
    span.append(el('strong',display(m.values[i])));
    stats.append(span);
  });
  article.append(row,stats,el('p',m.notes));
  return article;
}
function table(groups) {
  const wrap=el('div',undefined,'scroll'),t=el('table');
  wrap.tabIndex=0;
  t.setAttribute('aria-label','Team averages for matching records');
  const head=t.createTHead().insertRow();
  for (const h of ['Team','Matches',...db.metrics.map(Scout.fieldName)]) head.append(el('th',h));
  const body=t.createTBody();
  for (const g of groups) {
    const row=body.insertRow();
    row.append(el('th',g.team),el('td',g.count));
    for (const v of g.values) row.append(el('td',typeof v==='number'?Number(v.toFixed(2)):display(v)));
  }
  wrap.append(t);
  return wrap;
}
function render() {
  const filter=$('filter'),selected=filter.value;
  const events=[...new Set(db.matches.map(m=>m.event))].sort();
  filter.replaceChildren(new Option('All events',''),...events.map(v=>new Option(v,v)));
  $('events').replaceChildren(...events.map(v=>new Option(v,v)));
  if (events.includes(selected)) filter.value=selected;
  show();
}
function show() {
  const scouting=document.body.dataset.view==='scout' && phone.matches;
  $('scout').setAttribute('aria-pressed',scouting);
  if (!memory) $('storage').lastChild.textContent='Stored on this device · '+matchCount(db);
  $('avg').setAttribute('aria-pressed',avg);
  $('log').setAttribute('aria-pressed',!avg && !scouting);
  $('title').textContent=avg?'Team averages':'Match log';
  const q=$('query').value.trim().toLowerCase(),event=$('filter').value;
  const rows=db.matches.filter(m=>(!event||event===m.event)&&
    [m.event,m.match,String(m.team),m.notes,...m.values.filter(v=>typeof v==='string')].some(s=>s.toLowerCase().includes(q)));
  const groups=avg?Scout.averages(rows,db.metrics):[];
  $('count').textContent=avg?groups.length:rows.length;
  const out=$('results');
  out.replaceChildren();
  if (!rows.length) {
    const empty=el('div',undefined,'empty'),img=el('img');
    img.src='robot.svg';
    img.alt='';
    empty.append(img,el('h3',db.matches.length?'No matches found':avg?'No team averages yet':'No matches yet'),
      el('p',db.matches.length?'Try another search or event.':avg?'Save a match to see team averages.':'Save your first match to start the log.'));
    out.append(empty);
  } else if (avg) out.append(table(groups),el('small','Filtered matches · Numeric averages, yes rates, choice counts and text entries. Blanks excluded.'));
  else {
    rows.reverse();
    let offset=0;
    const more=button('Show more matches',page);
    function page() {
      more.remove();
      const batch=rows.slice(offset,offset+50).map(record);
      out.append(...batch);
      if (offset) batch[0].querySelector('button').focus();
      offset+=batch.length;
      if (offset<rows.length) out.append(more);
    }
    page();
  }
}
$('query').oninput=$('filter').onchange=show;
const phone=matchMedia('(max-width:750px)');
function view(id) {
  document.body.dataset.view=id;
  avg=id==='avg';
  show();
  if (phone.matches) window.scrollTo(0,0);
}
phone.addEventListener('change',show);
for (const id of ['log','avg','scout']) $(id).onclick=()=>view(id);
function modal(title,...nodes) {
  $('dialogTitle').textContent=title;
  $('problem').textContent='';
  $('body').replaceChildren(...nodes);
  if (!dialog.open) dialog.showModal();
  $('close').focus();
}
$('close').onclick=()=>dialog.close();
function config() {
  const list=el('div',undefined,'fields'),archive=el('div',undefined,'archives');
  const intro=el('p','Group up to 32 fields by phase. Rename a field to relabel past answers. Removing it or switching to an incompatible format archives those answers.');
  const restored=new Set();
  function add(definition,index=null,expand=true) {
    const item=el('details',undefined,'builderRow');
    const summary=el('summary'),title=el('span'),subtitle=el('small');
    summary.append(title,subtitle);
    const panel=el('div',undefined,'panel');
    const name=el('input'),type=el('select'),section=el('select'),options=el('textarea');
    name.maxLength=40;
    name.placeholder='e.g. Successful cycles';
    name.value=definition.name;
    for (const [id,text] of Object.entries(Scout.types)) type.add(new Option(text,id));
    type.value=definition.type;
    for (const s of Scout.sections) section.add(new Option(s,s));
    section.value=definition.section;
    options.rows=4;
    options.placeholder='Low\nMiddle\nHigh';
    options.value=definition.options.join('\n');
    function labeled(text,input) {
      const label=el('label',text);
      label.append(input);
      return label;
    }
    const choices=labeled('Options · one per line',options);
    const pair=el('div',undefined,'pair');
    pair.append(labeled('Answer type',type),labeled('Section',section));
    const tools=el('div',undefined,'fieldTools');
    const up=button('↑',()=>{
      if (item.previousElementSibling) list.insertBefore(item,item.previousElementSibling);
      up.focus();
    });
    const down=button('↓',()=>{
      if (item.nextElementSibling) list.insertBefore(item.nextElementSibling,item);
      down.focus();
    });
    up.setAttribute('aria-label','Move field up');
    down.setAttribute('aria-label','Move field down');
    const remove=button('Remove',()=>{
      item.remove();
      restored.delete(index);
      drawArchive();
    },'danger');
    tools.append(up,down,remove);
    function update() {
      title.textContent=name.value.trim()||'New field';
      subtitle.textContent=section.value+'  ·  '+Scout.types[type.value];
      choices.hidden=type.value!=='choice';
      remove.setAttribute('aria-label','Remove '+title.textContent);
    }
    name.oninput=type.onchange=section.onchange=update;
    update();
    panel.append(labeled('Field name',name),pair,choices,tools);
    item.append(summary,panel);
    item.read=()=>({index,definition:Scout.field(name.value.trim(),type.value,section.value,
      type.value==='choice'?options.value.split('\n').map(s=>s.trim()).filter(Boolean):[])});
    list.append(item);
    if (expand) {
      item.open=true;
      name.focus();
      item.scrollIntoView({block:'center'});
    }
  }
  function drawArchive() {
    archive.replaceChildren();
    db.metrics.forEach((f,i)=>{
      if (!f.archived || restored.has(i)) return;
      if (!archive.childElementCount) archive.append(el('strong','Archived fields'));
      const line=el('div',undefined,'archiveRow');
      line.append(el('span',Scout.fieldName(f,i)+' · '+Scout.types[f.type]),button('Restore',()=>{
        restored.add(i);
        drawArchive();
        add(f,i);
      }));
      archive.append(line);
    });
  }
  db.metrics.forEach((f,i)=>{ if (!f.archived) add(f,i,false); });
  drawArchive();
  const actions=el('div',undefined,'builderActions');
  actions.append(button('+ Add field',()=>add(Scout.field())),button('Save form',()=>{
    try {
      const rows=[...list.children].map(item=>item.read());
      const next=Scout.configure(db,rows);
      if (draft() && !confirm('Discard the unsaved match entry and apply this form?')) return;
      commit(next);
      reset();
      render();
      dialog.close();
      toast('Form saved'+(memory?' in memory only':' on this device'));
    } catch(e) {
      $('problem').textContent=e.message;
      $('problem').scrollIntoView({block:'nearest'});
    }
  },'primary'));
  modal('Form builder',intro,list,archive,actions);
}
$('custom').onclick=config;
$('config').onclick=config;
function download(content,ext) {
  const a=el('a');
  a.href=URL.createObjectURL(new Blob([content],{type:ext==='csv'?'text/csv;charset=utf-8':'application/json'}));
  a.download='scoutdeck-'+new Date().toISOString().replaceAll(':','-')+'.'+ext;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('export').onclick=()=>download(Scout.csv(db),'csv');
const backup=()=>download(JSON.stringify(db),'json');
function matchCount(data) {
  return data.matches.length+(data.matches.length===1?' match':' matches');
}
function preview(incoming) {
  let combined,detail;
  try {
    combined=Scout.merge(db,incoming);
    detail=db.matches.length?'Merge adds '+(combined.matches.length-db.matches.length)+' matches and skips identical records.':'Import uses the backup’s form.';
  } catch(e) {detail='Merge unavailable. '+e.message;}
  function apply(next,replace) {
    if (replace && !confirm('Replace all current fields and '+matchCount(db)+'? This also discards any unsaved entry. This cannot be undone.')) return;
    if (!replace && !db.matches.length && JSON.stringify(db.metrics)!==JSON.stringify(next.metrics) && !confirm('Replace the current form with the backup form?')) return;
    if (!replace && draft() && !confirm('Discard the unsaved entry and import?')) return;
    try {
      commit(next);
      reset(false);
      $('query').value=$('filter').value='';
      render();
      dialog.close();
      toast('Imported · '+matchCount(db));
    } catch(e) {$('problem').textContent=e.message;}
  }
  const merge=button(db.matches.length?'Merge matches':'Import and use backup form',()=>apply(combined,false),'primary');
  merge.disabled=!combined;
  modal('Review import',el('p','Current log has '+matchCount(db)+'. Backup has '+matchCount(incoming)+'.\nBackup fields · '+incoming.metrics.map(Scout.fieldName).join(', ')),
    el('p',detail),button('Back up current data',backup),merge,button('Replace all data…',()=>apply(incoming,true),'danger'));
}
$('data').onclick=()=>{
  const label=el('label','Restore or merge JSON'),input=el('input');
  input.type='file';
  input.accept='.json,application/json';
  label.append(input);
  input.onchange=async()=>{
    const file=input.files[0];
    if (!file) return;
    input.disabled=true;
    try {
      if (file.size>16*1024*1024) throw new Error('File exceeds 16 MiB.');
      const incoming=Scout.migrate(JSON.parse(await file.text()));
      if (dialog.open && input.isConnected) preview(incoming);
    } catch(e) {
      if (input.isConnected) $('problem').textContent=e instanceof SyntaxError?'Invalid JSON file.':e.message;
    } finally {input.disabled=false;input.value='';}
  };
  modal('Backup & data',el('p',memory?'Temporary session. Download your data before closing.':'Saved in this browser only. Clearing site data removes your matches.'),
    el('p',matchCount(db)+' · '+db.metrics.filter(f=>!f.archived).length+' active fields · '+Math.ceil(new Blob([JSON.stringify(db)]).size/1024)+' KB JSON'),
    el('p','Download JSON to keep the full form, archived answers and all matches. CSV is for spreadsheets.'),
    button('Download JSON backup',backup,'primary'),button('Export CSV',()=>download(Scout.csv(db),'csv')),label,
    el('p','Choose a Scoutdeck backup to preview changes. Nothing changes until you confirm. Maximum 16 MiB.'));
  if (damaged) $('body').append(button('Download unreadable local data',()=>download(raw,'json')));
};
document.body.dataset.view='scout';
reset();
render();

async function offlineStatus() {
  const status=$('offline');
  if (location.protocol==='file:') {
    status.classList.add('ready'); status.textContent='Offline · local files';
    return;
  }
  status.textContent='Preparing offline copy…';
  try {
    if (!navigator.serviceWorker) throw Error();
    const registration=await navigator.serviceWorker.register('./sw.js');
    const ready=await Promise.race([
      navigator.serviceWorker.ready,
      new Promise(resolve=>setTimeout(()=>resolve(null),15000))
    ]);
    if (!ready || !registration.active) throw Error();
    status.classList.add('ready'); const update=()=>status.textContent=navigator.onLine?'Ready offline':'Offline · cached';
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    update();
  } catch {
    status.textContent='Offline reopening unavailable';
  }
}
offlineStatus();
