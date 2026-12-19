
const D=JSON.parse(document.getElementById('collective-data').textContent);
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const glyphs={
moon:'M21 14A9.2 9.2 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z',sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',right:'M4 12h16m-6-6 6 6-6 6',more:'m9 6 6 6-6 6',back:'m10 18-6-6 6-6M4 12h16',out:'M6 18 18 6M6 6h12v12',x:'m6 6 12 12M18 6 6 18',down:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',door:'M4 21V10a8 8 0 0 1 16 0v11M2 21h20M8 21V10a4 4 0 0 1 8 0v11m-3-6h.2',key:'M14 13a5.7 5.7 0 1 0-3-3L3 18v3h4v-3h3v-2l4-3M17 7h.1',team:'M15 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M5 21v-1a6.5 6.5 0 1 1 13 0v1M17 5a3.5 3.5 0 0 1 0 6m2 3a5 5 0 0 1 3 5M6 5a3.5 3.5 0 0 0 0 6m-2 3a5 5 0 0 0-3 5',calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18M7 14h1m3 0h1m3 0h1m-9 3h1m3 0h1',star:'M10 4q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9ZM18 2q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Zm1 15v4m-2-2h4',book:'M12 7Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 2v13M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',bag:'M5 8h14l2 13H3ZM9 10V6a3 3 0 1 1 6 0v4',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',cut:'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0m-1-2L21 3m-5 12 5 5M8 8l5 5',leaf:'M5 18C-2 6 13 6 20 3c1 12-4 19-15 15Zm-2 3L16 9',gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8c-12-1-5-13 0 0 5-13 12-1 0 0Z',drop:'M12 2c-2 4-7 9-7 13a7 7 0 1 0 14 0c0-4-5-9-7-13ZM9 14q-1 3 2 4',globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',tap:'m6 3 13 10-6 1 3 6-3 1-3-6-4 4Z'}
const ic=k=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+glyphs[k]+'"/></svg>';
const btn=(act,label,cls='btn')=>'<button class="'+cls+'" data-go="'+esc(act)+'">'+label+'</button>', round=(act,k,title)=>'<button class="round" title="'+title+'" aria-label="'+title+'" data-go="'+act+'">'+ic(k)+'</button>';
const ext=(url,label)=>'<a class="link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+ic('out')+'</a>',link=k=>ext(D.src[k][1],D.src[k][0]),links=keys=>'<div class="flex wrap">'+keys.map(link).join('')+'</div>';
const cap=t=>'<div class="cap group">'+esc(t)+'</div>',flag=t=>'<span class="flag '+(['Listed','Proposed'].includes(t)?'good':'')+'">'+esc(t)+'</span>';
let view='map',filter='all',query='',sub='',modal='',stack=[],night=false;
const main=$('main'),dr=$('drawer'),rows=D.rows, sections=()=>D.sec;
const pref=['Rooms & rates','Member benefits','Practitioner directory','Events & tickets','Independent offerings'];
const sectionName=r=>r.cat[0]==='P'?pref[+r.cat[1]]:D.sec[+r.cat[1]][0];
const groupBy=(ar,fn)=>ar.reduce((a,x)=>{(a[fn(x)]??=[]).push(x);return a},{});
const navs={map:'Map',inventory:'Inventory',sites:'Sources',frequency:'Frequency',audit:'Audit'};
const intro=(tag,title,desc='',tool='')=>'<div class="intro"><div><div class="cap">'+tag+'</div><h1>'+title+'</h1>'+(desc?'<p>'+desc+'</p>':'')+'</div>'+tool+'</div>';
const foot=()=>'<footer class="between foot'+(view==='map'?'':' garden')+'"><div class="credit">'+(view==='map'?'':'<span class="logo"></span>')+'<span><span class="cap">Shear Karma &nbsp; / &nbsp; Healing Collective</span><span>Carlsbad, CA &nbsp; · &nbsp; Site audit, '+esc(D.auditDay)+'</span></span></div>'+btn(view==='sites'?'map':'sites',(view==='sites'?'Systems map':'Audit sources')+' '+ic('right'),'link')+'</footer>';
function header(){
 $('nav').innerHTML=Object.entries(navs).map(([k,v])=>btn(k,v+(k==='audit'?'<strong>'+D.issues.length+'</strong>':''),k===view||view==='demo'&&k==='map'?'on':'')).join('');
 document.querySelector('#nav button.on')?.setAttribute?.('aria-current','page');
 $('tools').innerHTML=btn('search',ic('search')+'Search<kbd>/</kbd>')+round('mode',night?'sun':'moon',night?'Switch to Linen':'Switch to Evening');
 $('tools').firstElementChild.setAttribute('aria-label','Search map');
}
function map(){
 const tabs=btn('demo',ic('calendar')+'Try room booking '+ic('right'),'btn filled');
 let s=intro('Proposed structure &nbsp; / &nbsp; Frequency Spaces','Healing <em>Collective</em>','',tabs);
 s+='<div class="map" id="board" role="group" aria-label="Collective systems"><svg class="wires" id="wires" aria-hidden="true"></svg>';
 s+=btn('paths','<span class="logo"></span><span class="serif">Collective<br><em>Space</em></span><span class="cap">View paths '+ic('right')+'</span>','hub');
 sections().forEach(([name,desc,icon],i)=>{
 s+='<button class="sat" data-go="branch'+i+'" style="--column:'+(i<4?1:3)+';--row:'+(1+i%4)+'" aria-haspopup="dialog"><span class="disc">'+ic(icon)+'</span><span><span class="serif">'+esc(name)+'</span><small>'+esc(desc)+'</small></span>'+ic('more')+'</button>'
 });
 s+='</div><div class="center note">'+ic('tap')+'Select an area to explore its pages, permissions and booking rules.</div>';
 s+='<section class="between band garden"><div><div class="cap">Explore the proposal</div><h3>One calendar for <em>every room</em></h3></div><div class="flex wrap">'+btn('demo','Try room booking '+ic('right'))+btn('flow1','Join as a member')+btn('flow2','Host a workshop')+'</div></section>';return s
}
function wires(){
 const b=$('board');if(!b||innerWidth<=740)return;
 const hub=b.querySelector('.hub');if(!hub)return;
 const w=hub.offsetWidth,h=hub.offsetHeight,rx=w/2+9,ry=Math.min(innerWidth*.14+9,(h+18)*.46);let s='';
 b.querySelectorAll('.sat').forEach((el,i)=>{
 const sig=i<4?-1:1,x=el.offsetLeft+(i<4?el.offsetWidth:0),y=el.offsetTop+el.offsetHeight/2,dy=[.21,.428,.645,.865][i%4]*(h+18),ey=hub.offsetTop-9+dy,ex=hub.offsetLeft+w/2+sig*rx*(dy>=ry?1:Math.sqrt(1-(1-dy/ry)**2));
 const d=ex-x;
 s+='<g id="line'+i+'"><path d="M'+x+' '+y+' C'+(x+d*.52)+' '+y+' '+(ex-d*.48)+' '+ey+' '+ex+' '+ey+'"/><circle cx="'+x+'" cy="'+y+'" r="3.6"/><circle cx="'+ex+'" cy="'+ey+'" r="3.6"/></g>';
 el.onmouseenter=el.onfocus=()=>$('line'+i)?.classList.add('lit');el.onmouseleave=el.onblur=()=>$('line'+i)?.classList.remove('lit')});$('wires').innerHTML=s;
}
window.addEventListener('resize',wires);
if(typeof ResizeObserver==='function'){const wireObserver=new ResizeObserver(wires);wireObserver.observe(main)}

const groups=['All records','Public inventory','Proposed','Check & fix'],codes=['all','P','C','issues'];
const check=r=>['Check','Conflict','Broken'].includes(r.status);
function match(r,q){return q.trim().toLowerCase().split(/\s+/).every(x=>[r.name,sectionName(r),r.price,r.group,r.note,r.status,r.path,...r.src.map(k=>D.src[k].join(' '))].join(' ').toLowerCase().includes(x))}
function filtered(){return rows.filter(r=>(filter==='all'||r.cat[0]===filter||filter==='issues'&&check(r))&&(!sub||sub===r.cat)&&match(r,query))}
const rowLabel=r=>r.cat.startsWith('C')?'Collective proposal':'Public inventory';
const sourceFooter=r=>r.src.length?links(r.src):'<span class="tiny">Proposed extension</span>';
function record(r,open=false){return '<details '+(open?'open':'')+'><summary><span>'+esc(r.name)+'</span>'+(check(r)?flag(r.status):'')+(r.price?'<span class="money">'+esc(r.price)+'</span>':'')+'</summary><div class="detail">'+(r.path?'<div class="route">'+esc(r.path)+'</div>':'')+'<p>'+esc(r.note)+'</p>'+sourceFooter(r)+'</div></details>'}
function grouped(a){return Object.entries(groupBy(a,r=>r.group)).map(([g,ar])=>cap(g)+ar.map(r=>record(r)).join('')).join('')}
const input=(id,ph,v='')=>'<input class="field" type="search" id="'+id+'" autocomplete="off" aria-label="'+ph+'" placeholder="'+ph+'" value="'+esc(v)+'">';
function inventory(){
 const options=[...new Set(rows.filter(r=>filter==='all'||filter===r.cat[0]||filter==='issues'&&check(r)).map(r=>r.cat))].sort();
 return intro('Public audit & planning','Offering <em>inventory</em>','Browse current offerings and proposed features. Filter by area to compare prices, booking rules and source pages.',btn('export',ic('down')+'Export CSV'))+
 '<div class="toolbar">'+groups.map((l,i)=>btn('filter'+codes[i],l,'pill '+(filter===codes[i]?'on':''))).join('')+'</div><div class="toolbar">'+input('find','Find an offering, practitioner or site',query)+'<select aria-label="Area" id="area"><option value="">All areas</option>'+options.map(k=>{let r=rows.find(r=>r.cat===k);return '<option value="'+k+'" '+(sub===k?'selected':'')+'>'+rowLabel(r)+' / '+sectionName(r)+'</option>'}).join('')+'</select>'+btn('filterall','Reset','link')+'</div><div id="table"></div>'
}
function fill(){
 let ar=filtered(),s='<div class="cap counts" aria-live="polite">'+ar.length+' records shown</div>';
 for(let [title,a] of Object.entries(groupBy(ar,r=>rowLabel(r)+' · '+sectionName(r)))){
 s+='<section class="sheet"><h3>'+esc(title)+'<small>'+a.length+'</small></h3>';
 for(let r of a)s+='<div class="indexrow"><div><b>'+esc(r.name)+'</b><small>'+esc(r.group)+'</small></div><div><div class="'+(r.path?'route':'money')+'">'+esc(r.price||r.path)+'</div>'+flag(r.status)+'</div><div class="muted">'+esc(r.note)+'</div><div>'+(r.src.length?r.src.map(link).join(''):btn('branchC'+r.cat[1],'View branch '+ic('right'),'link'))+'</div></div>';
 s+='</section>'}
 $('table').innerHTML=s||'';if(!ar.length)$('table').innerHTML+='<p class="copy">No matches. Change the search or select All records.</p>';
}
function csv(){
 let raw=[['Scope','Area','Group','Offering or feature','Price and time','Proposed path','Audit status','Description','Sources'],...filtered().map(r=>[rowLabel(r),sectionName(r),r.group,r.name,r.price,r.path,r.status,r.note,r.src.map(k=>D.src[k][1]).join(' | ')])];
 const val=v=>'"'+String(v).replace(/^([=+@-])/,"'$1").replace(/"/g,'""')+'"';
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+raw.map(r=>r.map(val).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='Healing-Collective-'+filter+'-inventory.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
const areaFor=k=>D.areas[k];
function siteTree(){
 const tree=D.sourceGroups;

 return '<section class="panel bottom"><div class="between wrap"><h3>Public source directory</h3>'+btn('filterP','Public inventory '+ic('right'),'link')+'</div><p class="copy">Open a section to review the source pages for this proposal.</p>'+tree.map(([title,keys,dest])=>'<details><summary><span>'+title+'</span></summary><div class="detail">'+links(keys.split(' '))+'<p><b>Includes</b> &nbsp; '+dest+'</p></div></details>').join('')+'</section>'
}
function sites(){return intro('Audit sources','Sites <em>& links</em>',"Follow a listing to its original page or check which offerings reference it.",btn('map','Return to map '+ic('right')))+siteTree()+'<div class="toolbar">'+input('siteFind','Search pages, providers and domains')+'</div><div id="dest"></div>'}
function siteResults(q=''){
 q=q.toLowerCase();let a=Object.keys(D.src).filter(k=>D.src[k].join(' ').toLowerCase().includes(q)||areaFor(k).toLowerCase().includes(q));let s='<div class="cap">'+a.length+' destinations</div>';
 for(let [g,keys] of Object.entries(groupBy(a,areaFor)))s+='<section class="sheet"><h3>'+g+'</h3><div class="sitegrid">'+keys.map(k=>{let [,url]=D.src[k];return '<div class="slot"><div class="between">'+link(k)+btn('src'+k,'Uses '+ic('more'),'link')+'</div><small>'+esc(url.replace('https://',''))+'</small></div>'}).join('')+'</div></section>';
 let more=D.extras.filter(x=>x.includes(q));if(more.length)s+=cap('Additional routes')+'<p class="copy">'+esc(D.directoryNote)+' </p><div class="sitegrid">'+more.map(p=>'<div class="slot route">/'+p+'</div>').join('')+'</div>';
 $('dest').innerHTML=s
}
function audit(){return intro(esc(D.auditDay)+' &nbsp; / &nbsp; Public pages','Audit <em>findings</em>','The audit follows the public website, its embedded calendar and its linked providers. It stops before submission or payment. Prices and availability can change.',btn('filterissues','Flagged records '+ic('right')))+'<div class="toolbar">'+['All','Fix first','Reconcile','Plan'].map((v,i)=>btn('severity'+i,v,'pill '+(severity===i?'on':''))).join('')+'</div><div class="issues">'+D.issues.map(([type,n,body,action,sources],i)=>severity&&type!==['','Fix first','Reconcile','Plan'][severity]?'':'<div class="issue"><div class="between">'+flag(type)+'<span class="cap">'+String(i+1).padStart(2,'0')+'</span></div><h3>'+esc(n)+'</h3><p>'+esc(body)+'</p><p class="fix"><b>Next step</b> &nbsp;'+esc(action)+'</p>'+links(sources.split(' '))+'</div>').join('')+'</div><p class="copy bottom">'+esc(D.scope)+'</p>'}
const repo=D.repository;
function frequency(){
 let s=intro('Collective &nbsp; / &nbsp; Operator view','Frequency <em>Spaces</em>','All entries in the Space module catalog are listed below. Access depends on plan, role and configuration. Paths describe the platform and do not imply a live Collective.',btn('branchC7','Business tools '+ic('right')));
 s+=architecture();
 for(let [t,a] of Object.entries(groupBy(D.mods,m=>m[1]))){s+=cap(t+' · '+a.length);s+=a.map(([label,,path,desc])=>'<details><summary><span>'+esc(label)+'</span></summary><div class="detail"><div class="route">'+esc(path?'/spaces/{slug}'+path:'Owner settings only')+'</div><p>'+esc(desc)+'</p>'+ext(repo+'lib/admin/modules/space-modules.ts','Module definition')+'</div></details>').join('')}
 return s
}
const flows=D.flows;

let severity=0;
const flowPanel=i=>{const [n,steps,src]=flows[i];return [n,'<div class="paths">'+steps.split(' · ').map((v,i)=>'<div class="step"><div class="cap num">'+String(i+1).padStart(2,'0')+'</div><div>'+esc(v)+'</div></div>').join('')+'</div>'+(src?links(src.split(' ')):btn(i===0?'demo':'branchC'+[0,1,5,2,6,2][i],i===0?'Try the booking model':'Explore this branch '+ic('right'),'btn filled'))]};
const rowbtn=(label,dest,subt='')=>btn(dest,'<span>'+esc(label)+(subt?'<small>'+esc(subt)+'</small>':'')+'</span>'+ic('more'),'rowbtn');
const coreAssoc=[[0],[1],[2,4],[3],[3],[3],[4],[0,1]];
const glue=D.relationships;
function branch(id){
 let idx=+id.slice(1),[title,,,,path]=D.sec[idx],ar=rows.filter(r=>r.cat===id);
 let s=(path?'<div class="route">'+path+'</div>':'')+'<p>'+glue[idx]+'</p>';

 {s+='<div class="toolbar">'+btn(idx===0||idx===3?'demo':idx===7?'frequency':'flow'+[0,1,5,0,2,2,4][idx],(idx===0||idx===3?'Try room booking':idx===7?'See all modules':'Follow the path')+ic('right'),'btn filled')+btn('sources'+idx,'Current listings')+'</div>';
 if(idx===0||idx===1)s+=rates();
 s+=grouped(ar)+cap('Connected areas')+[[3,1,4],[0,2,7],[3,6,5],[0,4,5],[3,5,7],[2,3,6],[2,3,7],[1,3,6]][idx].map(i=>rowbtn(D.sec[i][0],'branchC'+i)).join('')}
 return [title,s]
}
function modalPage(id){
 if(id==='paths')return ["Collective paths",'<p>Trace a visitor or member journey through the '+"proposed Collective."+'</p>'+flows.map(([n,p],i)=>rowbtn(n,'flow'+i,p.split(' · ')[0])).join('')];
 if(id.startsWith('branch'))return branch(id.slice(6));
 if(id.startsWith('flow'))return flowPanel(+id.slice(4));
 if(id.startsWith('sources')){let i=+id.slice(7),ar=rows.filter(r=>coreAssoc[i].includes(r.cat[0]==='P'?+r.cat[1]:-1));if(i===5)ar=ar.filter(r=>/Rooted|Rewire|Protecting|Manifesting/.test(r.name));if(i===6)ar=ar.concat(rows.filter(r=>r.cat==='P2'));return ['Current listings','<p>Public references for '+D.sec[i][0].toLowerCase()+'. These are source listings, not confirmed future inventory.</p>'+grouped(ar)]}
 if(id.startsWith('src')){let k=id.slice(3),ar=rows.filter(r=>r.src.includes(k));return [D.src[k][0],link(k)+cap('Referenced by')+ar.map(r=>rowbtn(r.name,'rec'+rows.indexOf(r),rowLabel(r)+' / '+r.group)).join('')]}
 if(id.startsWith('rec')){let r=rows[+id.slice(3)];return [r.name,'<div class="between wrap">'+flag(r.status)+'<span class="money">'+esc(r.price)+'</span></div>'+cap(rowLabel(r)+' / '+r.group)+'<p>'+esc(r.note)+'</p>'+(r.path?'<p class="route">'+esc(r.path)+'</p>':'')+sourceFooter(r)+'<div class="bottom">'+btn('area'+r.cat,'Browse '+esc(sectionName(r))+ic('right'))+'</div>']}
 return ['Search the map','<div class="toolbar">'+input('lookup','Search services, prices, members or tools')+'</div><div id="results"></div>']
}
function look(v){let a=rows.filter(r=>match(r,v)),m=D.mods.filter(r=>r.join(' ').toLowerCase().includes(v.toLowerCase()));$('results').innerHTML=cap(v?'Results · '+(a.length+m.length):'Explore')+(v?a.map(r=>rowbtn(r.name,'rec'+rows.indexOf(r),rowLabel(r)+' · '+r.group+(r.price?' · '+r.price:''))).join('')+m.map(r=>rowbtn(r[0],'frequency','Frequency · '+r[1])).join('')+(a.length+m.length?'':'<p class="copy">No matching entries.</p>'):D.shortcuts.map(t=>rowbtn(t,'find'+t)).join(''))}
function show(id,back=false){
 if(!back&&dr.open)stack.push([modal,$('lookup')?.value,dr.scrollTop]);
 modal=id;
 let [title,s]=modalPage(id);dr.innerHTML='<div class="drawerbar between"><div class="flex">'+(stack.length?round('prev','back','Previous'):'')+'<span class="cap">'+(id==='search'?'All areas':id.startsWith('src')||id.startsWith('sources')?'Public inventory':id.startsWith('rec')?'Record':"Collective proposal")+'</span></div>'+round('close','x','Close')+'</div><div class="inner"><h2 id="dt">'+esc(title)+'</h2>'+s+'</div>';if(!dr.open)dr.showModal();dr.scrollTop=0;if(id==='search'){look('');$('lookup').oninput=e=>look(e.target.value);$('lookup').focus()}else dr.querySelector('[data-go="close"]').focus()
}
function closeD(){if(dr.open)dr.close();stack=[];modal=''}
dr.addEventListener('cancel',e=>{e.preventDefault();closeD()});dr.onclick=e=>{if(e.target===dr&&e.clientX<dr.getBoundingClientRect().left)closeD()};
const strategy=D.architecture;

function rollout(){
const a=D.choices;

return '<section class="panel bottom"><h3>Implementation decisions</h3><p class="copy">Proposed additions to Frequency. These names describe the design and can change during implementation.</p>'+a.map(([q,items])=>'<details><summary>'+q+'</summary><div class="detail">'+items.map(([t,b])=>'<b>'+t+'</b><p style="overflow-wrap:anywhere">'+b+'</p>').join('')+'</div></details>').join('')+'</section>'
}
function architecture(){
return '<section class="bottom panel"><div class="cap">Recommended architecture</div><h2 style="margin:12px 0">'+esc(D.heading)+'</h2><p class="copy">'+esc(D.lead)+'</p><div class="toolbar">'+btn('demo','Test the booking rules '+ic('right'),'btn filled')+btn('branchC2','Practitioner profile')+btn('branchC3','Calendar views')+'</div>'+strategy.map(([i,title,body,found,build,refs])=>'<details><summary><span><small class="cap">'+i+'</small> &nbsp;'+title+'</span></summary><div class="detail"><p>'+body+'</p><b>What exists</b><p>'+found+'</p><b>What to add</b><p>'+build+'</p><div class="flex wrap">'+refs.split(',').map(x=>{let [u,n]=x.split('|');return ext(repo+u,n)}).join('')+'</div></div></details>').join('')+'</section>'+
'<section class="panel bottom"><h3>Build order</h3>'+D.build.map(([t,b],i)=>'<div class="step"><span class="num">'+(i+1)+'</span><div><b>'+t+'</b><p>'+b+'</p></div></div>').join('')+'</section>'+rollout()+cap('Space module catalog')

}
const rates=()=>'<div class="rates"><div><b>Hourly rate</b><b>Public</b><b>Member</b></div><div><span>Main space</span><span>$'+D.mainRate[0]+'</span><span>$'+D.mainRate[1]+'</span></div><div><span>Private room</span><span>$'+D.privateRate[0]+'*</span><span>$'+D.privateRate[1]+'</span></div></div><p class="tiny" style="margin-top:10px">'+esc(D.comparison)+'</p><div class="toolbar">'+links(['rent','wix'])+'</div>';
const places=['Main space','Room A','Room B','Host A','Host B'];
const seed=()=>[{rs:[0,3],a:10,b:12,n:'Workshop'},{rs:[1,4],a:13,b:14,n:'Session'},{rs:[2],a:15,b:16,n:'Hold',hold:true}];
let bookings=seed(),trial=[0,3,10,1,1,0],next=1;
const labels=['Location','Practitioner','Start time','Duration','Rate','Setup'],choices=[['Main space','Room A','Room B','Full venue'],['No host','Host A','Host B'],[9,10,11,12,13,14,15,16,17],['1 hour','2 hours','3 hours'],['Nonmember','Member'],['None','1 hour']];
const hour=x=>(x%12||12)+(x<12?' am':' pm');
function demo(){return intro('Collective proposal &nbsp; / &nbsp; Interactive example','Room <em>booking</em>','Try reservations on a sample day. Room A, Room B and the two hosts are examples. No booking or payment is sent.',btn('map',ic('back')+'Collective map'))+
'<div class="sandbox"><div class="panel"><h3>Try a reservation</h3><div class="fgrid">'+labels.map((name,i)=>'<label>'+name+'<select aria-label="'+name+'" id="c'+i+'">'+choices[i].map((opt,j)=>{let v=i===1?[9,3,4][j]:i===2?opt:i===3?j+1:j;return '<option value="'+v+'" '+(trial[i]===v?'selected':'')+'>'+(i===2?hour(opt):opt)+'</option>'}).join('')+'</select></label>').join('')+'</div><div id="quote" aria-live="polite"></div><div class="between wrap">'+btn('add','Reserve in demo','btn filled')+btn('reset','Reset day','link')+'</div></div><div class="panel"><div class="between"><h3>Collective calendar</h3><span class="cap">Pacific time</span></div><p class="copy">Each row represents one resource. A reservation can occupy several rows. The dashed outline shows your request.</p><div class="board" id="lanes"></div><div id="active"></div></div></div><div class="issues bottom"><div class="panel"><h3>Member pricing</h3>'+rates()+'<p class="tiny">The model waives setup charges for members while still blocking the time. It assumes public setup is billable. Full-venue pricing requires a quote.</p></div><div class="panel"><h3>What blocks a time?</h3><p class="copy">Two sessions can run at once in separate rooms with different hosts. A full-venue rental needs every room free. A held room, shared practitioner or occupied setup hour blocks the request.</p><p class="copy">The example runs in this file only. Production enforcement needs a shared database transaction across every booking source.</p>'+btn('frequency','See the build plan '+ic('right'),'link')+'</div></div>'}
function calc(){const [loc,host,start,duration,member,setup]=trial,rs=loc===3?[0,1,2]:[loc];if(host!==9)rs.push(host);const a=start-setup,b=start+duration;const busy=rs.filter(i=>bookings.some(x=>x.rs.includes(i)&&a<x.b&&b>x.a));
 const valid=a>=9&&b<=18,amount=loc===3?'Quote required':'$'+((loc===0?D.mainRate:D.privateRate)[member?1:0]*(duration+(member?0:setup)))+(loc>0&&!member?'*':'');return {rs,a,b,busy,valid,amount,ok:!busy.length&&valid}}
function updateDemo(){
 let {rs,a,b,busy,valid,amount,ok}=calc();$('quote').innerHTML='<div class="result '+(ok?'':'warn')+'"><div class="between wrap"><b>'+(ok?'Available':valid?'Time conflict':'Outside hours')+'</b><b>'+amount+'</b></div><p>'+(!valid?'Use a start and end between 9 am and 6 pm, including setup.':busy.length?busy.map(j=>places[j]).join(' and ')+(busy.length>1?' are':' is')+' already reserved. Try another time or resource.':hour(a)+' to '+hour(b)+' including setup. All requested resources are free.')+'</p></div>';
 document.querySelector('[data-go="add"]').disabled=!ok;
 const tile=(x,c)=>'<div class="tile '+c+'" title="'+esc(x.n)+' · '+hour(x.a)+' – '+hour(x.b)+'" style="grid-column:'+(Math.max(9,x.a)-7)+' / span '+(Math.min(18,x.b)-Math.max(9,x.a))+'">'+esc(x.n)+'</div>';
 $('lanes').innerHTML='<div class="lane top"><b>9 am – 6 pm</b>'+choices[2].map(t=>'<span>'+hour(t).replace(' ','')+'</span>').join('')+'</div>'+places.map((p,i)=>'<div class="lane"><b>'+p+'</b>'+bookings.filter(x=>x.rs.includes(i)).map(x=>tile(x,x.hold?'hold':'booked')).join('')+(rs.includes(i)?tile({a,b,n:busy.includes(i)?'Busy':'Try'},'preview'):'')+'</div>').join('');
 $('active').innerHTML=bookings.filter(x=>x.mine||x.hold).map(x=>'<div class="between bottom"><small>'+x.n+' · '+x.rs.map(j=>places[j]).join(', ')+' · '+hour(x.a)+'–'+hour(x.b)+'</small>'+btn('remove'+bookings.indexOf(x),x.hold?'Release hold':'Cancel','link')+'</div>').join('');
}
function render(){header();main.innerHTML=({map,inventory,sites,frequency,audit,demo}[view])()+foot();if(view==='map')wires();
 if(view==='inventory'){$('find').oninput=e=>{query=e.target.value;fill()};$('area').onchange=e=>{sub=e.target.value;fill()};fill()}
 if(view==='sites'){$('siteFind').oninput=e=>siteResults(e.target.value);siteResults()}
 if(view==='demo'){trial.forEach((v,i)=>$('c'+i).onchange=e=>{trial[i]=+e.target.value;updateDemo()});updateDemo()}
}
function go(act){
 if(act==='mode'){night=!night;document.documentElement.classList.toggle('night',night);document.documentElement.dataset.th=night?'night':'day';header();return}
 if(act==='export')return csv();
 if(act==='close')return closeD();
 if(act==='prev'){let [id,q,y]=stack.pop();show(id,true);if(q&&$('lookup')){$('lookup').value=q;look(q)}dr.scrollTop=y;return}
 if(act.startsWith('find')){let q=act.slice(4);$('lookup').value=q;look(q);return}
 if(act.startsWith('branch')&&act.length===7)act='branch'+"C"+act.slice(-1);
 if(/^(search|paths|branch|flow|sources|src|rec)/.test(act)){

 show(act);return}
 if(act==='add'){let t=calc();if(t.ok)bookings.push({...t,mine:true,n:'Test '+next++});return updateDemo()}
 if(act==='reset'){bookings=seed();trial=[0,3,10,1,1,0];next=1;return render()}
 if(act.startsWith('remove')){bookings.splice(+act.slice(6),1);return updateDemo()}
 closeD();

 if(act.startsWith('filter')||act.startsWith('area')||act==='inventory'){filter=act==='inventory'?'all':act.startsWith('area')?act[4]:act.slice(6);sub=act.startsWith('area')?act.slice(4):'';query='';view='inventory'}
 else if(act.startsWith('severity')){severity=+act.slice(-1);view='audit'}
 else{view=act;severity=0}
 render();window.scrollTo({top:0,behavior:'instant'})
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b&&!b.disabled)go(b.dataset.go)});
document.addEventListener('keydown',e=>{if((e.key==='/'||((e.metaKey||e.ctrlKey)&&e.key==='k'))&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){e.preventDefault();go('search')}});
render();document.fonts.ready.then(wires);

;(() => {
  // A single set of resource checks powers the quote, alternate times and booking confirmation.
  const bothHosts=5;
  function evaluate([room,person,start,length,member,setup]){
    const rs=room===3?[0,1,2]:[room];
    if(person===bothHosts) rs.push(3,4);
    else if(person!==9) rs.push(person);
    const a=start-setup,b=start+length,valid=a>=9&&b<=18;
    const collisions=bookings.filter(x=>x.a<b&&a<x.b&&x.rs.some(i=>rs.includes(i)));
    const busy=rs.filter(i=>collisions.some(x=>x.rs.includes(i)));
    const [pubRate,memberRate]=room?D.privateRate:D.mainRate;
    const rate=member?memberRate:pubRate;
    const paid=length+(member?0:setup);
    const amount=room===3?'Quote required':'$'+rate*paid+(room&&!member?'*':'');
    return {a,b,rs,valid,busy,collisions,ok:valid&&!busy.length,amount,rate,paid,
      publicPrice:pubRate*(length+setup),memberPrice:memberRate*length,start,length,setup,member,room};
  }
  calc=()=>evaluate(trial);
  const initialUpdate=updateDemo;
  const isDOM=!!main.querySelectorAll;
  const range=(a,b)=>hour(a)+'–'+hour(b);
  const plural=h=>h+(h===1?' hour':' hours');
  const alternatives=()=>choices[2].filter(t=>t!==trial[2]&&evaluate(trial.map((v,i)=>i===2?t:v)).ok);
  let receipt=null;
  function priceExplanation(q){
    if(q.room===3) return 'All rooms are held together. Pricing requires a separate quote.';
    const setup=q.setup?(q.member?' · Setup included':' · Includes setup'):'';
    const compare=q.member?'Public $'+q.publicPrice+(q.room?'*':''):'Member $'+q.memberPrice;
    return '$'+q.rate+' × '+plural(q.paid)+setup+'<br>'+compare+' · '+(q.room?'Estimated saving':'Member saving')+' $'+(q.publicPrice-q.memberPrice);
  }
  function quoteContent(q,confirmed){
    const state=confirmed?'Reserved in demo':q.ok?'Available':!q.valid?'Outside hours':'Time conflict';
    const msg=confirmed||q.ok
      ?placesFor(q)+' · '+range(q.start,q.b)+(q.setup?'<br>Setup '+range(q.a,q.start):'')
      :!q.valid?'Keep setup and the full session between 9 am and 6 pm.'
      :q.collisions.map(x=>x.rs.filter(i=>q.rs.includes(i)).map(i=>places[i]).join(', ')+' · '+range(x.a,x.b)+' · '+esc(x.n)).join('<br>');
    let s='<div class="result hc-estimate '+(confirmed||q.ok?'':'warn')+'"><div class="between wrap"><b>'+state+'</b><b>'+q.amount+'</b></div><p>'+msg+'</p><p class="hc-breakdown">'+priceExplanation(q)+'</p>';
    if(!q.ok){
      const free=alternatives(),later=free.filter(t=>t>q.start),fallback=!later.length;
      const slots=fallback?free.slice(-3):later.slice(0,3);
      s+='<div class="hc-options">';
      if(slots.length){
        s+='<strong>'+(fallback?'Earlier openings':'Next available starts')+'</strong><div class="flex wrap">'+slots.map(t=>btn('slot'+t,hour(t),'hc-time')).join('')+'</div>';
      } else s+='<p>These resources have no other opening today. Try a shorter visit or a different selection.</p>';
      s+='</div>';
    }
    if(confirmed) s+=btn('remove'+bookings.indexOf(confirmed),'Undo reservation','link hc-undo');
    return s+'</div>';
  }
  function placesFor(q){
    return [choices[0][q.room],...q.rs.filter(i=>i>2).map(i=>places[i])].join(', ');
  }
  updateDemo=function(){
    initialUpdate();
    if(!isDOM)return;
    const hosts=$('c1');
    if(!hosts.querySelector('option[value="5"]')){
      const o=document.createElement('option');
      o.value=bothHosts;o.textContent='Both hosts';hosts.append(o);
    }
    hosts.value=String(trial[1]);
    const q=calc(),confirmed=receipt&&q.collisions.includes(receipt)&&receipt.key===trial.join('/')?receipt:null;
    if(!confirmed) receipt=null;
    const quote=$('quote'),add=main.querySelector('[data-go="add"]');
    quote.setAttribute('aria-atomic','true');
    quote.innerHTML=quoteContent(q,confirmed);
    add.textContent=confirmed?'Reserved':q.room===3?'Hold venue in demo':'Reserve in demo';
    add.disabled=!q.ok;
    const board=$('lanes');
    board.setAttribute('role','region');
    board.setAttribute('aria-label','Room and practitioner schedules. Pacific time.');
    board.tabIndex=0;
    board.querySelectorAll('.lane:not(.top)').forEach((lane,i)=>{
      const resource=bookings.filter(x=>x.rs.includes(i));
      const tiles=lane.querySelectorAll('.tile:not(.preview)');
      tiles.forEach((tile,j)=>{
        const x=resource[j];
        if(!x)return;
        const desc=x.n+' · '+range(x.a,x.b);
        tile.setAttribute('aria-label',desc);tile.title=desc;tile.setAttribute('role','img');
        if(x===confirmed)tile.classList.add('hc-just-booked');
      });
      const preview=lane.querySelector('.preview');
      if(!preview)return;
      if(confirmed||!q.valid) {preview.remove();return;}
      const busy=q.busy.includes(i);
      preview.classList.toggle('hc-free',!busy);
      preview.textContent=busy?'Busy':'Free';
      preview.title=preview.textContent+' · '+range(q.a,q.b);
      preview.setAttribute('aria-label',preview.title);preview.setAttribute('role','img');
    });
    const active=$('active');
    const pending=bookings.filter(x=>x.hold||x.mine);
    active.innerHTML=pending.length?cap('Demo reservations & holds')+pending.map(x=>{
      const label=x.mine?placesFor(x):x.rs.map(i=>places[i]).join(', ');
      const times=x.mine&&x.setup?'Setup '+hour(x.a)+' · Session '+range(x.start,x.b):range(x.a,x.b);
      return '<div class="hc-booking"><div><strong>'+esc(x.n)+' · '+esc(label)+'</strong><small>'+times+(x.mine?' · '+x.amount:'')+'</small></div>'+btn('remove'+bookings.indexOf(x),x.hold?'Release hold':'Cancel','link')+'</div>';
    }).join(''):'';
    active.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-label',b.textContent+' · '+pending[i].n+' · '+range(pending[i].a,pending[i].b)));
  };

  // Search exact destinations, including module entries and the steps behind a journey.
  const normalize=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const rank=(query,title,rest)=>{
    const a=normalize(title),b=normalize(rest);
    if(!query.split(' ').every(w=>a.includes(w)||b.includes(w)))return 0;
    return a===query?6:a.startsWith(query)?5:a.includes(query)?4:query.split(' ').every(w=>a.includes(w))?3:b.includes(query)?2:1;
  };
  const entries=[
    ...D.sec.map(([label,hint,,,path],i)=>[label,'branchC'+i,'Map · '+hint,path]),
    ...flows.map(([label,steps],i)=>[label,'flow'+i,'Member path',steps]),
    ...D.mods.map(([label,group,path,description,id],i)=>[label,'module'+i,'Frequency · '+group,[path,description,id].join(' ')]),
    ...rows.map((r,i)=>[r.name,'rec'+i,[rowLabel(r),r.group,r.price].filter(Boolean).join(' · '),[sectionName(r),r.status,r.path,r.note,...r.src.map(k=>D.src[k][0])].join(' ')]),
    ...Object.entries(D.src).map(([k,[title,url]])=>[title,'src'+k,'Source · '+areaFor(k),url]),
    ['Try room booking','demo','Interactive demo','calendar room cost hours resources overlap rate pricing conflict setup host'],
    ['Audit findings','audit','Public site','issues review reconcile fixes'],
    ['Business tools','frequency','Frequency · Build plan','architecture module catalog proposal implementation']
  ];
  look=function(v){
    const query=normalize(v);
    const hits=query?entries.map(([title,to,label,more])=>({title,to,label,score:rank(query,title,label+' '+more)})).filter(r=>r.score).sort((a,b)=>b.score-a.score):[];
    const count=hits.length;
    const shortcuts=D.shortcuts;
    $('results').innerHTML='<div role="status" aria-live="polite">'+cap(query?'Results · '+count:'Explore')+'</div>'+
      (query?(count?hits.map(r=>rowbtn(r.title,r.to,r.label)).join(''):'<p class="copy">No match. Try a service, person or tool.</p>'+btn('clearQuery','Clear search','link')):shortcuts.map(t=>rowbtn(t,'find'+t)).join(''));
  };

  const pathRecords=D.destinations;

  const originalPage=modalPage;
  modalPage=function(id){
    if(id.startsWith('module')){
      const i=Number(id.slice(6)),[title,group,path,desc]=D.mods[i];
      return [title,cap('Frequency · '+group)+'<p>'+esc(desc)+'</p><div class="route">'+esc(path?'/spaces/{slug}'+path:'Owner settings only')+'</div><div class="toolbar">'+btn('catalog'+i,'Show in module catalog '+ic('right'),'btn filled')+ext(repo+'lib/admin/modules/space-modules.ts','Module definition')+'</div>'];
    }
    const [title,html]=originalPage(id);
    if(id.startsWith('rec')){
      const r=rows[Number(id.slice(3))];
      if(r.cat[0]==='C')return [title,html+'<div class="hc-related">'+btn('branch'+r.cat,'Open '+esc(sectionName(r))+' on the map '+ic('right'),'link')+'</div>'];
    }
    return [title,html];
  };

  const originalGo=go,originalShow=show,originalFill=fill;
  const focusEl=(el)=>{if(el&&el.focus)el.focus({preventScroll:true})};
  const focusHeading=()=>{const h=main.querySelector('h1');if(h){h.tabIndex=-1;focusEl(h)}};
  const pick=(root,action)=>Array.from(root.querySelectorAll('[data-go]')).find(el=>el.dataset.go===action);
  const markSelection=()=>{
    if(!isDOM)return;
    document.querySelectorAll('nav [data-go]').forEach(el=>{
      if(el.classList.contains('on'))el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
    });
    main.querySelectorAll('.pill').forEach(el=>el.setAttribute('aria-pressed',String(el.classList.contains('on'))));
    document.querySelectorAll('[data-go="search"]').forEach(el=>el.setAttribute('aria-keyshortcuts','/ Control+k Meta+k'));
    document.querySelectorAll('[data-go^="branch"],[data-go="paths"],[data-go="search"]').forEach(el=>el.setAttribute('aria-haspopup','dialog'));
  };
  const focusStack=[];
  show=function(id,back=false){
    if(isDOM&&!back){
      if(!dr.open)focusStack.length=0;
      else focusStack.push(document.activeElement?.dataset?.go||'');
    }
    originalShow(id,back);
    if(!isDOM)return;
    if(id.startsWith('module')){
      const eyebrow=dr.querySelector('.drawerbar .cap');if(eyebrow)eyebrow.textContent='Frequency module';
    }
    if(/^flow\d+$/.test(id)){
      const steps=pathRecords[Number(id.slice(4))];
      dr.querySelectorAll('.paths .step').forEach((step,i)=>{
        const idx=rows.findIndex(r=>r.cat[0]==='C'&&r.name===steps[i]);
        if(idx<0)return;
        const label=step.lastElementChild;
        if(!label)return;
        label.innerHTML=btn('rec'+idx,esc(label.textContent)+ic('more'),'hc-step');
        label.classList.add('hc-stepwrap');
      });
    }
    if(id==='search')$('lookup').setAttribute('aria-controls','results');
    else {
      const h=$('dt');if(h){h.tabIndex=-1;focusEl(h)}
    }
  };
  fill=function(){
    originalFill();
    if(!isDOM)return;
    const current=filtered();
    $('table').querySelectorAll('.indexrow').forEach(row=>{
      const name=row.querySelector('b');
      if(!name)return;
      const r=current.find(r=>r.name===name.textContent);
      if(!r)return;
      name.innerHTML=btn('rec'+rows.indexOf(r),esc(r.name)+ic('more'),'hc-drill');
    });
  };
  function openModule(i){
    originalGo('frequency');
    if(!isDOM)return;
    const entry=Array.from(main.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent.trim()===D.mods[i][0]);
    if(!entry)return;
    entry.open=true;
    const summary=entry.querySelector('summary');
    entry.classList.add('hc-jump');
    entry.scrollIntoView?.({block:'center',behavior:'instant'});
    focusEl(summary);
    const bar=document.createElement('div');
    bar.className='hc-return';
    bar.innerHTML=btn('recoverSearch',ic('back')+'Return to search','link');
    entry.querySelector('.detail').append(bar);
  }
  let priorSearch='';
  go=function(action){
    if(action==='clearQuery'){
      $('lookup').value='';look('');focusEl($('lookup'));return;
    }
    if(action==='recoverSearch'){
      show('search');$('lookup').value=priorSearch;look(priorSearch);return;
    }
    if(action==='search'&&dr.open&&modal==='search'){focusEl($('lookup'));return}
    if(/^module\d+$/.test(action)){
      priorSearch=$('lookup')?.value||'';
      show(action);return;
    }
    if(/^catalog\d+$/.test(action)){openModule(Number(action.slice(7)));return}
    if(/^slot\d+$/.test(action)){
      const t=Number(action.slice(4));
      if(!alternatives().includes(t))return;
      trial[2]=t;
      $('c2').value=String(t);
      updateDemo();
      if(isDOM)focusEl(pick(main,'add'));
      return;
    }
    const previousView=view,oldMain=isDOM&&main.firstElementChild;
    if(action==='add'){
      if(!calc().ok)return;
      const count=bookings.length;
      originalGo(action);
      if(bookings.length>count){
        bookings.at(-1).key=trial.join('/');
        receipt=bookings.at(-1);updateDemo();
        if(isDOM)focusEl($('quote').querySelector('.hc-undo'));
      }
      return;
    }
    if(action==='reset')receipt=null;
    const priorFocus=action==='prev'?focusStack.pop():null;
    originalGo(action);
    if(!isDOM)return;
    if(dr.open){
      if(priorFocus)focusEl(pick(dr,priorFocus));
      if(action.startsWith('find'))focusEl($('lookup'));
      return;
    }
    markSelection();
    if(action==='mode'){focusEl(pick(document,'mode'));return}
    if(/^remove\d+$/.test(action)){
      focusEl($('quote').querySelector('.hc-time')||pick(main,'add'));return;
    }
    if(previousView!==view||main.firstElementChild!==oldMain){
      if(/^(filter|severity)/.test(action)&&previousView===view&&pick(main,action))focusEl(pick(main,action));
      else if(action==='reset')focusEl($('c0'));
      else focusHeading();
    }
  };
  if(!isDOM)return;
  markSelection();
  document.addEventListener('keydown',e=>{
    if(!dr.open)return;
    if(e.altKey&&e.key==='ArrowLeft'&&stack.length){
      e.preventDefault();go('prev');return;
    }
    if(modal!=='search'||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    const field=$('lookup'),buttons=Array.from($('results').querySelectorAll('button'));
    const i=buttons.indexOf(document.activeElement);
    if(e.key==='Enter'&&e.target===field&&normalize(field.value)&&buttons.length){
      e.preventDefault();buttons[0].click();return;
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key)||(i===-1&&e.target!==field))return;
    e.preventDefault();
    const target=buttons[i+(e.key==='ArrowDown'?1:-1)]||field;
    target.focus({preventScroll:true});target.scrollIntoView?.({block:'nearest'});
  });
})();

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== 'https://shearkarma.frequencylocal.com') return
  const css = event.data?.shearFaces
  if (typeof css !== 'string' || !css.startsWith('@font-face{')) return
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
  requestAnimationFrame(() => document.fonts.ready.then(wires))
})
