'use strict';
const Scout = (() => {
  const key = 'scoutdeck.v1';
  const legacy = () => ({version:1, metrics:['Auto points','Teleop points','Endgame points'], matches:[]});
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function shape(obj, fields) {
    check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
      Object.keys(obj).length === fields.length && fields.every(k => Object.hasOwn(obj,k)),
      'Unexpected or missing fields. Use a Scoutdeck JSON backup.');
  }
  function label(s, max, name) {
    check(typeof s === 'string' && s.trim() && s === s.trim() && s.length <= max &&
      !/[\x00-\x1f\x7f]/.test(s), 'Enter a valid ' + name + ' (1–' + max + ' characters, no surrounding spaces).');
    return s.replace(/\s+/g,' ').toLowerCase();
  }
  const identity = m => JSON.stringify([label(m.event,80,'event'), label(m.match,30,'match'), m.team]);

  const types={counter:'Counter',number:'Number',boolean:'Yes / No',choice:'Choice',text:'Text'};
  const sections=['Scoring','Autonomous','Teleop','Endgame','Robot & strategy','Other'];
  function field(name='',type='counter',section='Scoring',options=[]) {
    return {name,type,section,options,archived:false};
  }
  function migrate(data) {
    validate(data);
    if (data.version===2) return data;
    return {...data,version:2,metrics:data.metrics.map(name=>field(name))};
  }
  const fresh=()=>migrate(legacy());
  function fieldName(f,i) {
    if (typeof f==='string') return f;
    return f.archived?f.name+' (archive '+(i+1)+')':f.name;
  }
  function validValue(f,v) {
    if (v===null) return true;
    switch (f.type) {
      case 'boolean': return typeof v==='boolean';
      case 'choice': return f.options.includes(v);
      case 'text': return typeof v==='string' && v.trim() && v.length<=500 && !v.includes('\0');
      default: return Number.isFinite(v) && Math.abs(v)<=1e9;
    }
  }
  function validateFields(fields) {
    check(fields.length<=512,'Form exceeds 512 fields including archives. Save a backup before starting a new log.');
    const active=new Set();
    for (const f of fields) {
      shape(f,['name','type','section','options','archived']);
      const name=label(f.name,40,'field name');
      check(typeof f.type==='string' && Object.hasOwn(types,f.type) && sections.includes(f.section) &&
        typeof f.archived==='boolean' && Array.isArray(f.options),'Invalid field settings.');
      if (f.type==='choice') {
        check(f.options.length>=2 && f.options.length<=20 &&
          new Set(f.options.map(o=>label(o,50,'choice'))).size===f.options.length,
          'Provide 2–20 distinct options for '+f.name+'.');
      } else check(!f.options.length,'Only choices may have options.');
      if (!f.archived) {
        check(!active.has(name),'Use unique field names. Duplicate field “'+f.name+'”.');
        active.add(name);
      }
    }
    check(active.size>=1 && active.size<=32,'Use 1–32 active fields.');
  }
  function validate(db) {
    shape(db,['version','metrics','matches']);
    check([1,2].includes(db.version) && Array.isArray(db.matches), 'Invalid backup or unsupported version.');
    check(Array.isArray(db.metrics),'Missing field list.');
    if (db.version===2) validateFields(db.metrics);
    else {
    check(db.metrics.length >= 1 && db.metrics.length <= 16, 'Use 1–16 metrics.');
    check(new Set(db.metrics.map(s=>label(s,40,'metric name'))).size === db.metrics.length,'Metric names must be unique.');
    }
    const seen = new Set();
    db.matches.forEach(m => {
      shape(m,['event','match','team','values','notes']);
      check(Number.isInteger(m.team) && m.team >= 1 && m.team <= 99999,'Team must be a whole number from 1 to 99999.');
      const id = identity(m);
      check(!seen.has(id),'Duplicate event, match and team. Edit the existing match instead.');
      seen.add(id);
      check(typeof m.notes === 'string' && m.notes.length <= 2000 && !m.notes.includes('\0'),'Invalid notes (maximum 2000 characters).');
      check(Array.isArray(m.values) && m.values.length === db.metrics.length &&
        m.values.every((v,i)=>validValue(db.metrics[i],v)) &&
        m.values.some(v=>v!==null),'Enter at least one observation. Check field types, choices and the ±1 billion number limit.');
    });
    return db;
  }
  // Each editor row references the original column. Rebuild all records atomically.
  // Incompatible definitions become new columns. Old answers stay in a read-only archive.
  function configure(db, rows) {
    const used=new Set(), columns=[];
    for (const {index,definition} of rows) {
      let source=null;
      if (index!==null) {
        const old=db.metrics[index];
        check(old && !used.has(index),'Invalid field reference.');
        const numeric=t=>['counter','number'].includes(t);
        const compatible=old.type===definition.type || (numeric(old.type)&&numeric(definition.type));
        if (compatible && db.matches.every(m=>validValue(definition,m.values[index]))) {
          source=index;
          used.add(index);
        }
      }
      columns.push({source,definition:{...definition,archived:false}});
    }
    db.metrics.forEach((f,i)=>{
      if (!used.has(i) && (f.archived || db.matches.some(m=>m.values[i]!==null)))
        columns.push({source:i,definition:{...f,archived:true}});
    });
    return validate({...db,metrics:columns.map(c=>c.definition),matches:db.matches.map(m=>({
      ...m,values:columns.map(c=>c.source===null?null:m.values[c.source])
    }))});
  }
  function merge(db, incoming) {
    validate(db);
    validate(incoming);
    if (!db.matches.length) return incoming;
    const signature=data=>JSON.stringify(data.metrics.map(f=>typeof f==='string'?f:[f.name,f.type,f.section,f.options,f.archived]));
    check(signature(db)===signature(incoming),'Forms differ. Use matching fields, order and archives to merge.');
    const byID = new Map(db.matches.map(m=>[identity(m),m]));
    const matches = db.matches.slice();
    for (const m of incoming.matches) {
      const old = byID.get(identity(m));
      if (!old) matches.push(m);
      else check(['event','match','team','notes','values'].every(k=>JSON.stringify(old[k])===JSON.stringify(m[k])),
        'Conflicting match for team '+m.team+' at '+m.event+' ('+m.match+'). Resolve the conflict before merging, or use Replace.');
    }
    return validate({...db,matches});
  }
  function averages(matches,fields=[]) {
    const groups = new Map();
    for (const m of matches) {
      if (!groups.has(m.team)) groups.set(m.team,[]);
      groups.get(m.team).push(m);
    }
    return [...groups].sort(([a],[b])=>a-b).map(([team,rows])=>({
      team,count:rows.length,values:rows[0].values.map((_,i)=>{
        const nums = rows.map(m=>m.values[i]).filter(v=>v!==null);
        if (!nums.length) return null;
        if (fields[i]?.type==='boolean') return Math.round(100*nums.filter(Boolean).length/nums.length)+'% yes';
        if (fields[i]?.type==='choice') return fields[i].options.map(o=>[o,nums.filter(n=>n===o).length])
          .filter(([,count])=>count).map(([o,count])=>o+' × '+count).join(', ');
        if (fields[i]?.type==='text') return nums.length+' noted';
        return nums.reduce((a,b)=>a+b,0)/nums.length;
      })
    }));
  }
  function csv(db) {
    function cell(v) {
      if (typeof v !== 'string') return String(v ?? '');
      if (/^[\s\x00-\x1f]*[=+@\-＝＋＠－]/u.test(v) || /^[\t\r\n]/.test(v)) v = "'"+v;
      return '"'+v.replaceAll('"','""')+'"';
    }
    return [['Event','Match','Team',...db.metrics.map(fieldName),'Notes'],...db.matches.map(m=>
      [m.event,m.match,m.team,...m.values.map(v=>typeof v==='boolean'?(v?'Yes':'No'):v),m.notes])].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
  }
  function commit(storage, previous, db) {
    const next = JSON.stringify(validate(db));
    check(storage.getItem(key) === previous,'Another tab changed your data. Back up this tab if needed, then reload.');
    storage.setItem(key,next);
    return next;
  }
  return {key,fresh,types,sections,field,fieldName,migrate,validate,configure,merge,averages,csv,commit};
})();
if (typeof module !== 'undefined') module.exports = Scout;
