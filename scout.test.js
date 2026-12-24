'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('./core.js');
const match=(overrides={})=>({event:'City Open',match:'Q1',team:254,values:[1,2,3],notes:'',...overrides});
const db=(...matches)=>({version:1,metrics:['Auto points','Teleop points','Endgame points'],matches});

test('JSON round trip preserves markup, Unicode, quotes and line breaks as data',()=>{
  const data=db(match({notes:'<img src=x onerror=alert(1)> "🛠"\nnext'}));
  assert.deepEqual(S.validate(JSON.parse(JSON.stringify(data))),data);
});
test('rejects invalid backups before merge',()=>{
  const original=db(match());
  for (const candidate of [null,[],{}, {...db(),version:2},{...db(),extra:true},
    {...db(),metrics:[]},{...db(),metrics:['x','X']},{...db(),metrics:[' ']},
    {...db(),metrics:Array.from({length:17},(_,i)=>String(i))},
    {...db(),matches:'bad'}, db(null),db(match({extra:1})),
    JSON.parse('{"version":1,"matches":[],"metrics":["a"],"__proto__":{}}')]) {
    assert.throws(()=>S.merge(original,candidate));
    assert.deepEqual(original,db(match()));
  }
});
test('rejects invalid fields, missing readings, numerical strings and nonfinite values',()=>{
  for (const fields of [{event:' '},{match:'Q\n1'},{team:0},{team:1.2},{team:'254'},
    {team:100000},{notes:5},{notes:'x'.repeat(2001)},{values:[1,2]},
    {values:[null,null,null]},...['1',NaN,Infinity,-1e10,{},true].map(x=>({values:[x,1,2]}))])
    assert.throws(()=>S.validate(db(match(fields))));
});
test('event, match and team uniquely identify a record',()=>{
  assert.throws(()=>S.validate(db(match(),match({event:'city  open',match:'q1'}))),/Duplicate/);
  S.validate(db(match(),match({team:1}),match({event:'Regional'}),match({match:'F1'})));
});
test('team averages count zero, ignore blanks and keep teams separate',()=>{
  assert.deepEqual(S.averages([match(),match({team:1,values:[-1,2,null]}),match({match:'Q2',values:[0,2.5,null]})]),
    [{team:1,count:1,values:[-1,2,null]},{team:254,count:2,values:[0.5,2.25,3]}]);
  assert.deepEqual(S.averages([]),[]);
});
test('metric edits preserve retained columns and leave new ones blank',()=>{
  const old=S.migrate(db(match()));
  const next=S.configure(old,[{definition:S.field('Renamed'),index:2},{definition:S.field('Cycles'),index:null}]);
  assert.deepEqual(next.matches[0].values,[3,null,1,2]);
  assert.deepEqual(next.metrics.map(f=>f.archived),[false,false,true,true]);
  assert.deepEqual(old, S.migrate(db(match())));
  assert.throws(()=>S.configure(old,[]));
});
test('merge skips exact duplicates and adds distinct matches',()=>{
  const a=db(match()), b=db(match(),match({team:2}));
  assert.deepEqual(S.merge(a,b),b);
  assert.deepEqual(a,db(match()));
  assert.deepEqual(S.merge(db(),b),b);
});
test('merge rejects conflicting values, notes and metrics atomically',()=>{
  const a=db(match());
  for (const fields of [{notes:'different'},{values:[4,2,3]}])
    assert.throws(()=>S.merge(a,db(match({team:2}),match(fields))),/Conflicting/);
  assert.throws(()=>S.merge(a,{...db(match()),metrics:['A','B','C']}),/differ/);
  assert.deepEqual(a,db(match()));
});
test('CSV quotes commas, line breaks, headers and dangerous text, preserving negative numbers',()=>{
  const data=db(match({event:'=1',match:'@Q',notes:'  +x,"hey"\nline',values:[-4,0,null]}));
  data.metrics=['-x','a,b','c'];
  assert.equal(S.csv(data),`"Event","Match","Team","'-x","a,b","c","Notes"\r\n"'=1","'@Q",254,-4,0,,"'  +x,""hey""\nline"\r\n`);
});
test('storage commits add, edit and delete, and reject stale snapshots',()=>{
  const map=new Map(), storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  const first=S.commit(storage,null,db(match()));
  const second=S.commit(storage,first,db(match({notes:'edited'})));
  assert.throws(()=>S.commit(storage,first,db()),/Another tab/);
  assert.equal(JSON.parse(storage.getItem(S.key)).matches[0].notes,'edited');
  S.commit(storage,second,db());
  assert.deepEqual(JSON.parse(storage.getItem(S.key)),db());
});
test('failed writes propagate and invalid changes never reach storage',()=>{
  let writes=0;
  const storage={getItem:()=>null,setItem(){writes++;throw Error('quota');}};
  assert.throws(()=>S.commit(storage,null,db(match({team:-1}))));
  assert.equal(writes,0);
  assert.throws(()=>S.commit(storage,null,db(match())),/quota/);
  assert.equal(writes,1);
});

const mixed=()=>({version:2,metrics:[
  S.field('Score'),S.field('Time','number','Teleop'),S.field('Climb','boolean','Endgame'),
  S.field('Role','choice','Robot & strategy',['Defense','Scoring']),S.field('Notes on auto','text','Autonomous')
],matches:[match({values:[0,4.75,false,'Defense','<b>fast</b>']})]});
const rows=d=>d.metrics.map((definition,index)=>({definition,index}));

test('v1 local storage and JSON migrate without changing the source or blank values',()=>{
  const legacy=db(match({values:[0,-3.5,null],notes:'legacy'}));
  let raw=JSON.stringify(legacy);
  const storage={getItem:()=>raw,setItem:(k,v)=>{assert.equal(k,'scoutdeck.v1');raw=v;}};
  const upgraded=S.migrate(JSON.parse(storage.getItem(S.key)));
  assert.equal(upgraded.version,2);
  assert.deepEqual(upgraded.metrics,S.fresh().metrics);
  assert.equal(raw,JSON.stringify(legacy));
  S.commit(storage,raw,upgraded);
  assert.deepEqual(S.migrate(JSON.parse(raw)).matches,legacy.matches);
  assert.deepEqual(S.merge(upgraded,S.migrate(legacy)),upgraded);
});
test('mixed JSON and CSV preserve No, zero, decimals and escaped text',()=>{
  const d=mixed();
  assert.deepEqual(S.migrate(JSON.parse(JSON.stringify(d))),d);
  assert.match(S.csv(d),/0,4.75,"No","Defense","<b>fast<\/b>"/);
  d.matches[0].values[4]='=2+2';
  assert.match(S.csv(d),/"'=2\+2"/);
});
test('typed summaries exclude null and retain observed zero and false',()=>{
  const d=mixed();
  d.matches.push(match({match:'Q2',values:[4,null,true,'Scoring',null]}),
    match({match:'Q3',values:[null,5.25,null,'Defense','steady']}));
  assert.deepEqual(S.averages(d.matches,d.metrics)[0].values,[2,5,'50% yes','Defense × 2, Scoring × 1','2 noted']);
});
test('incompatible field changes preserve the entire original column',()=>{
  const d=mixed(), r=rows(d);
  r[1].definition=S.field('Time','counter');
  r[2].definition=S.field('Climb','text');
  r[3].definition=S.field('Role','choice','Other',['Support','Scoring']);
  const result=S.configure(d,r);
  assert.deepEqual(result.matches[0].values,[0,4.75,null,null,'<b>fast</b>',false,'Defense']);
  assert.deepEqual(result.metrics.slice(-2).map(f=>f.archived),[true,true]);
  assert.match(S.csv(result),/Climb \(archive 6\)/);
  assert.deepEqual(S.migrate(JSON.parse(JSON.stringify(result))),result);
  assert.deepEqual(d,mixed());
});
test('removing every original field and restoring them later loses no observations',()=>{
  const old=mixed();
  const next=S.configure(old,[{index:null,definition:S.field('New season')}]);
  assert.deepEqual(next.matches[0].values,[null,...old.matches[0].values]);
  assert.deepEqual(S.configure(next,rows(next).slice(1)),old);
});
test('invalid typed values and invalid forms cannot be imported',()=>{
  for(const [i,v] of [[0,'1'],[1,true],[2,'false'],[3,'unknown'],[4,42],[4,'x'.repeat(501)]]) {
    const d=mixed();
    d.matches[0].values[i]=v;
    assert.throws(()=>S.migrate(d));
  }
  for(const patch of [{type:'__proto__'},{options:['A','a']},{options:['Defense']},
      {archived:1},{section:'Bad'},{name:'score'},{extra:true}]) {
    const d=mixed();
    Object.assign(d.metrics[3],patch);
    assert.throws(()=>S.migrate(d));
  }
});
test('mixed merge is atomic on conflicts and incompatible forms',()=>{
  const d=mixed(), incoming=mixed();
  incoming.matches[0].values[2]=true;
  assert.throws(()=>S.merge(d,incoming),/Conflicting/);
  incoming.metrics[0].name='New season';
  assert.throws(()=>S.merge(d,incoming),/differ/);
  assert.deepEqual(d,mixed());
});
