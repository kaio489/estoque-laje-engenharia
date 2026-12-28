'use strict';
const $=id=>document.getElementById(id);
const C=window.LAJE_CONFIG||{}, MODE=new URLSearchParams(location.search).get('demo')==='1';
const LOCAL='laje-central-demo-v1', SESSION='laje-central-session-v1';
const fmtMoney=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const fmtN=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:3});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>crypto.randomUUID();
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')};
const dateISO=d=>new Date(d+'T12:00:00Z');
const addDays=(d,n)=>{const x=dateISO(d);x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const days=(a,b)=>Math.round((dateISO(b)-dateISO(a))/86400000);
const df=d=>d?String(d).slice(0,10).split('-').reverse().join('/'):'—';
const timeNow=()=>new Date().toISOString();
const stamp=d=>d?new Date(d).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}):'—';
const round=n=>Math.round((Number(n)+Number.EPSILON)*1000)/1000;
const byDate=(a,b)=>String(b.date||b.start||b.created).localeCompare(String(a.date||a.start||a.created));
const blank=()=>({schema:1,items:[],moves:[],loans:[],rentals:[],events:[],suppliers:[],works:[],audit:[],settings:{noticeDays:5}});
let data=blank(), revision=0, session=null, user=null, page='dashboard', search='', filter='', busy=false, reportKind='movements', calMode='month', calendarDate=today(), pendingEmail='', reportStart=today().slice(0,7)+'-01', reportEnd=today(), dialogSave=null,timer;
const nav=[['OPERAÇÃO',[['dashboard','▦','Visão geral'],['stock','◫','Estoque próprio'],['movements','⇄','Entradas e saídas'],['loans','↪','Empréstimos'],['rentals','▣','Locações de terceiros']]],['ORGANIZAÇÃO',[['agenda','▤','Agenda'],['suppliers','▥','Fornecedores'],['works','⌂','Obras e destinos']]],['GESTÃO',[['reports','▥','Relatórios'],['history','◷','Histórico'],['alexa','◉','Assistente Alexa'],['settings','⚙','Configurações']]]];
const labels=Object.fromEntries(nav.flatMap(x=>x[1].map(y=>[y[0],y[2]])));
const notify=(s,error=false)=>{clearTimeout(timer);$('toast').textContent=s;$('toast').className=error?'error':'';$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,4500)};
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const match=(...vals)=>norm(vals.join(' ')).includes(norm(search));
const pick=(arr,key)=>arr.find(o=>o.id===key);
const itemName=key=>pick(data.items,key)?.name||'Item indisponível';
const supplierName=key=>pick(data.suppliers,key)?.name||'Não informado';
const workName=key=>pick(data.works,key)?.name||key||'Não informado';
const titleCase=s=>String(s||'');
const status=(t,cl='')=>'<span class="pill '+cl+'">'+esc(t)+'</span>';
const action=(name,label,extra='',cl='mini')=>'<button class="'+cl+'" data-action="'+esc(name)+'" data-id="'+esc(extra)+'">'+esc(label)+'</button>';
const header=(title,sub,buttons='')=>'<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div><div class="page-actions">'+buttons+'</div></div>';
const empty=(title,sub='',button='')=>'<div class="empty"><span class="empty-icon">◇</span><b>'+esc(title)+'</b><p>'+esc(sub)+'</p>'+button+'</div>';
const card=(title,body,opts='',sub='')=>'<section class="card"><div class="card-head"><div><h2>'+esc(title)+'</h2>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>'+opts+'</div><div class="card-body">'+body+'</div></section>';
const metric=(title,value,sub,icon,cl='')=>'<div class="kpi"><div class="kpi-head">'+esc(title)+'<span class="kpi-icon '+cl+'">'+icon+'</span></div><b>'+esc(value)+'</b><small>'+esc(sub)+'</small></div>';
const table=(columns,rows,emptyText='Nenhum registro encontrado.',emptySub='',button='')=>rows.length?'<div class="table-wrap"><table><thead><tr>'+columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty(emptyText,emptySub,button);
const rowInfo=(a,b='')=>'<b>'+esc(a)+'</b>'+(b?'<small>'+esc(b)+'</small>':'');
const buttons=(...a)=>'<div class="row-buttons">'+a.join('')+'</div>';
const option=(value,label,selected='')=>'<option value="'+esc(value)+'" '+(String(value)===String(selected)?'selected':'')+'>'+esc(label)+'</option>';
const filt=(opts)=>'<div class="filterbar"><div class="search">⌕ <input id="search" type="search" aria-label="Pesquisar" placeholder="Pesquisar..." value="'+esc(search)+'"></div>'+(opts?.length?'<select id="filter" aria-label="Filtrar">'+option('','Todos os registros',filter)+opts.map(x=>option(x[0],x[1],filter)).join('')+'</select>':'')+'</div>';
function validatePayload(p){if(!p||p.schema!==1)throw Error('Versão de dados não reconhecida.');for(const k of ['items','moves','loans','rentals','events','suppliers','works','audit'])if(!Array.isArray(p[k]))throw Error('Estrutura de dados inválida.');return p}
function loadDemo(){try{const raw=localStorage.getItem(LOCAL);data=raw?validatePayload(JSON.parse(raw)):blank()}catch(e){data=blank();notify('Não foi possível ler a demonstração local.',true)}}
function saveSession(s){session=s;sessionStorage.setItem(SESSION,JSON.stringify(s))}
async function request(path,options={},auth=false){
 if(!C.url||!C.key)throw Error('Conexão com Supabase não configurada.');
 const headers={apikey:C.key,'Content-Type':'application/json',...options.headers};
 if(auth){if(!session?.access_token)throw Error('Sessão encerrada. Entre novamente.');headers.Authorization='Bearer '+session.access_token}
 const r=await fetch(C.url+path,{...options,headers});let j=null;try{j=await r.json()}catch{}
 if(!r.ok)throw Error(j?.msg||j?.message||j?.error_description||j?.error||('Erro de conexão ('+r.status+').'));
 return j;
}
async function refreshSession(){
 if(!session?.refresh_token)return;
 if(session.expires_at&&session.expires_at*1000>Date.now()+60000)return;
 const s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
 saveSession({...s,expires_at:Math.floor(Date.now()/1000)+(s.expires_in||3600)});
}
async function getUser(){await refreshSession();user=await request('/auth/v1/user',{},true);if(!user?.id)throw Error('Usuário não autenticado.')}
async function cloudLoad(){
 await refreshSession();let r=await request('/rest/v1/laje_workspace?select=revision,payload&user_id=eq.'+encodeURIComponent(user.id),{},true);
 if(!Array.isArray(r))throw Error('Resposta do banco inválida.');
 if(!r.length){try {r=await request('/rest/v1/laje_workspace',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({user_id:user.id,revision:0,payload:blank()})},true)}catch(e){throw Error('Acesso não autorizado ou conta ainda não confirmada. Use o e-mail autorizado.')}}
 if(!r?.length)throw Error('Sem acesso ao espaço de trabalho.');
 data=validatePayload(r[0].payload);revision=r[0].revision;
}
async function save(next){
 validatePayload(next);
 if(MODE){localStorage.setItem(LOCAL,JSON.stringify(next));data=next;return;}
 await refreshSession();
 const r=await request('/rest/v1/laje_workspace?user_id=eq.'+encodeURIComponent(user.id)+'&revision=eq.'+revision,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload:next,revision:revision+1})},true);
 if(!r?.length){await cloudLoad();throw Error('Os dados foram alterados em outra sessão. Atualizei a tela; tente novamente.')}
 revision=r[0].revision;data=validatePayload(r[0].payload);
}
async function change(description,fn){
 if(busy)throw Error('Aguarde a sincronização anterior.');
 busy=true;
 try{let next=structuredClone(data);fn(next);next.audit.unshift({id:id(),date:timeNow(),description,source:MODE?'Demonstração':'Painel web'});await save(next);render();notify('Registro salvo com sucesso.')}finally{busy=false}
}
async function sync(silent=false){
 if(MODE){loadDemo();render();if(!silent)notify('Demonstração atualizada.');return}
 if(busy||$('modal').open)return;
 busy=true;try{await cloudLoad();render();if(!silent)notify('Dados sincronizados.')}catch(e){if(!silent)notify(e.message,true)}finally{busy=false}
}
function showLogin(msg=''){
 $('app').hidden=true;$('login').hidden=false;$('loginMsg').textContent=msg;
}
function showApp(){
 $('login').hidden=true;$('app').hidden=false;$('sideMode').textContent=MODE?'Modo demonstração':'Banco conectado';$('sideSub').textContent=MODE?'Dados somente neste navegador':'Supabase · privado';$('logout').innerHTML=MODE?'↪ <span>Sair da demonstração</span>':'↪ <span>Sair do painel</span>';
 render();
}
function setSession(res){saveSession({...res,expires_at:Math.floor(Date.now()/1000)+(res.expires_in||3600)})}
async function connect(){await getUser();await cloudLoad();showApp()}
async function init(){
 $('topDate').textContent=new Date().toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo',weekday:'short',day:'2-digit',month:'short',year:'numeric'});
 if(MODE){loadDemo();showApp();return}
 try{
  const hash=new URLSearchParams(location.hash.slice(1));
  if(hash.has('access_token')){setSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),expires_in:Number(hash.get('expires_in')||3600)});window.history.replaceState(null,'',location.pathname+location.search);}
  else {session=JSON.parse(sessionStorage.getItem(SESSION)||'null')}
  if(hash.has('error_description'))throw Error(hash.get('error_description'));
  if(session?.access_token){await connect();return}
  showLogin();
 }catch(e){sessionStorage.removeItem(SESSION);session=null;showLogin(e.message)}
}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{pendingEmail=new FormData(e.target).get('email').trim().toLowerCase();await request('/auth/v1/otp?redirect_to='+encodeURIComponent(location.origin+'/'),{method:'POST',body:JSON.stringify({email:pendingEmail,create_user:true})});$('loginMsg').textContent='Confira seu e-mail. Abra o link de acesso ou informe o código, caso tenha recebido um.';$('otpForm').hidden=false;}catch(err){$('loginMsg').textContent=err.message}finally{btn.disabled=false}});
$('otpForm').addEventListener('submit',async e=>{e.preventDefault();e.submitter.disabled=true;try{const result=await request('/auth/v1/verify',{method:'POST',body:JSON.stringify({email:pendingEmail,token:new FormData(e.target).get('token').trim(),type:'email'})});setSession(result);await connect()}catch(err){$('loginMsg').textContent=err.message}finally{e.submitter.disabled=false}});
$('passwordToggle').onclick=()=>{const visible=$('passwordForm').hidden;$('passwordForm').hidden=!visible;$('loginForm').hidden=visible;$('otpForm').hidden=true;$('passwordToggle').textContent=visible?'Usar link por e-mail':'Usar senha cadastrada';$('loginMsg').textContent='';};
$('passwordForm').addEventListener('submit',async e=>{e.preventDefault();e.submitter.disabled=true;try{const f=new FormData(e.target);const result=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:String(f.get('email')).trim().toLowerCase(),password:f.get('password')})});setSession(result);await connect()}catch(err){sessionStorage.removeItem(SESSION);session=null;$('loginMsg').textContent=err.message}finally{e.submitter.disabled=false}});
$('demoBtn').onclick=()=>location.href=location.pathname+'?demo=1';
$('logout').onclick=async()=>{if(!MODE&&session){try{await request('/auth/v1/logout',{method:'POST'},true)}catch{}}sessionStorage.removeItem(SESSION);location.href=location.pathname};
$('refresh').onclick=()=>sync();
$('openNav').onclick=()=>$('sidebar').classList.add('open');$('closeNav').onclick=()=>$('sidebar').classList.remove('open');
function go(p){if(!labels[p])return;page=p;search='';filter='';$('sidebar').classList.remove('open');render();window.scrollTo({top:0});if(p==='alexa'&&!MODE)loadAlexa();}
function stockState(i){return i.qty<=0?['Sem estoque','red','empty']:i.qty<=i.minimum?['Atenção','warn','low']:['Em dia','','ok']}
function loanState(l){return l.returned?['Devolvido','gray','returned']:l.due<today()?['Em atraso','red','late']:days(today(),l.due)<=data.settings.noticeDays?['Vence em breve','warn','due']:['Emprestado','','active']}
function rentalCalc(r,at=today()){
 const start=r.start,end=r.returned||at,span=Math.max(0,days(start,end)),n=Number(r.qty||1),rate=Number(r.rate||0);
 const hourly=r.mode==='hour',cycle=r.mode==='day'?1:r.mode==='week'?7:30;
 const periods=hourly?0:Math.max(1,Math.floor(span/cycle)+1);
 const due=hourly?r.due:addDays(start,periods*cycle-1);
 const base=hourly?Number(r.hours||0)*n*rate:periods*n*rate;
 return {periods,due,cost:Math.max(0,Math.round((base+Number(r.extra||0)-Number(r.discount||0))*100)/100),base};
}
function rentalState(r){if(r.returned)return ['Devolvido','gray','returned'];const x=rentalCalc(r);if(x.due&&x.due<today())return ['Em atraso','red','late'];if(x.due&&days(today(),x.due)<=data.settings.noticeDays)return ['Vence em breve','warn','due'];return ['Em andamento','','active']}
const activeLoans=()=>data.loans.filter(l=>!l.returned);
const activeRentals=()=>data.rentals.filter(r=>!r.returned);
const dueEvents=()=>data.events.filter(e=>!e.done&&e.date<=today());
function allAlerts(){return [...data.items.filter(i=>i.qty<=i.minimum).map(i=>({title:i.name,detail:'Estoque: '+fmtN(i.qty)+' '+i.unit+' / mínimo '+fmtN(i.minimum),page:'stock',level:i.qty<=0?'red':'warn'})),...activeRentals().filter(r=>['due','late'].includes(rentalState(r)[2])).map(r=>({title:r.name,detail:'Locação · '+df(rentalCalc(r).due),page:'rentals',level:rentalState(r)[1]})),...activeLoans().filter(l=>['due','late'].includes(loanState(l)[2])).map(l=>({title:itemName(l.item),detail:'Empréstimo · '+df(l.due),page:'loans',level:loanState(l)[1]})),...dueEvents().map(e=>({title:e.title,detail:'Agenda · '+df(e.date)+(e.time?' às '+e.time:''),page:'agenda',level:e.date<today()?'red':'warn'}))]}
function renderNav(){
 $('nav').innerHTML=nav.map(([g,items])=>'<div class="nav-group">'+g+'</div>'+items.map(([k,icon,title])=>'<button class="nav-button '+(page===k?'active':'')+'" data-page="'+k+'" '+(page===k?'aria-current="page"':'')+'><span class="nav-icon">'+icon+'</span><span>'+title+'</span></button>').join('')).join('');
 $('crumb').textContent=labels[page];const a=allAlerts().length;$('alertBadge').textContent=a;$('alertBadge').hidden=!a;
}
function render(keepFocus=false){
 const old=$('search'),pos=old?.selectionStart;renderNav();
 const views={dashboard:dashboard,stock:stock,movements:movements,loans:loans,rentals:rentals,agenda:agenda,suppliers:suppliers,works:works,reports:reports,history:history,alexa:alexa,settings:settings};
 $('main').innerHTML=(MODE?'<div class="notice-card" style="margin-bottom:17px"><div><b>Modo demonstração</b><p>Os dados ficam apenas neste navegador e não são enviados ao banco.</p></div>'+action('seed','Carregar exemplos','','secondary')+'</div>':'')+views[page]();
 if(keepFocus&&$('search')){$('search').focus();try{$('search').setSelectionRange(pos,pos)}catch{}}
}
function dashboard(){
 const alerts=allAlerts(),todayEvents=data.events.filter(e=>e.date===today()&&!e.done).sort((a,b)=>a.time.localeCompare(b.time)),recent=[...data.moves].sort(byDate).slice(0,5);
 const cost=activeRentals().reduce((n,r)=>n+rentalCalc(r).cost,0);
 let hist=[];for(let i=6;i>=0;i--){const date=addDays(today(),-i),m=data.moves.filter(x=>x.date===date);hist.push({date,inc:m.filter(x=>x.type==='entrada'||x.type==='devolucao').length,out:m.filter(x=>x.type==='saida'||x.type==='emprestimo').length})}
 const max=Math.max(1,...hist.flatMap(x=>[x.inc,x.out]));
 const chart='<div class="legend"><span><i></i>Entradas</span><span><i class="out"></i>Saídas</span></div><div class="chart">'+hist.map(x=>'<div class="bar-wrap"><div class="bars"><div class="bar" style="height:'+Math.max(2,x.inc/max*100)+'%" title="'+x.inc+' entradas"></div><div class="bar out" style="height:'+Math.max(2,x.out/max*100)+'%" title="'+x.out+' saídas"></div></div><small>'+df(x.date).slice(0,5)+'</small></div>').join('')+'</div>';
 const alertsHtml=alerts.length?alerts.slice(0,5).map(a=>'<div class="list-row"><span class="kpi-icon amber">!</span><div class="grow">'+rowInfo(a.title,a.detail)+'</div>'+action('nav','Ver',a.page)+'</div>').join(''):empty('Tudo em dia','Não há alertas pendentes.');
 const recentHtml=recent.length?recent.map(m=>'<div class="list-row"><span class="kpi-icon">'+(m.delta>=0?'↙':'↗')+'</span><div class="grow">'+rowInfo(m.name||itemName(m.item),m.type+' · '+df(m.date))+'</div><strong>'+esc((m.delta>0?'+':'')+fmtN(m.delta))+'</strong></div>').join(''):empty('Nenhuma movimentação','Os lançamentos recentes aparecerão aqui.');
 const agendaHtml=todayEvents.length?todayEvents.slice(0,5).map(e=>'<div class="list-row"><span class="kpi-icon blue">◷</span><div class="grow">'+rowInfo(e.title,(e.time||'Dia todo')+' · '+e.type)+'</div>'+action('event-done','Concluir',e.id)+'</div>').join(''):empty('Agenda livre hoje','Cadastre compromissos e tarefas.',action('event-new','+ Compromisso','','secondary'));
 const quick='<div class="quick">'+[['item-new','◫','Novo item'],['move-new','⇄','Movimentação'],['rental-new','▣','Nova locação'],['event-new','▤','Novo compromisso']].map(([a,i,l])=>'<button data-action="'+a+'"><span class="kpi-icon">'+i+'</span>'+l+'</button>').join('')+'</div>';
 return header('Visão geral','Acompanhe a operação da Laje Engenharia.',action('move-new','+ Nova movimentação','','primary'))+
 '<div class="grid kpis">'+metric('Itens cadastrados',fmtN(data.items.length),'Materiais e equipamentos','◫')+metric('Estoque em alerta',fmtN(data.items.filter(i=>i.qty<=i.minimum).length),'Itens que precisam de atenção','!','amber')+metric('Locações ativas',fmtN(activeRentals().length),'Equipamentos de terceiros','▣','blue')+metric('Custo previsto ativo',fmtMoney(cost),'Locações em andamento','R$')+'</div>'+
 '<div class="notice-card '+(alerts.length?'warn':'')+'"><div><b>'+esc(alerts.length?alerts.length+' alerta(s) precisam de atenção':'Nenhuma pendência crítica')+'</b><p>'+esc(alerts.length?'Confira os vencimentos e níveis de estoque.':'Estoque, prazos e agenda serão monitorados aqui.')+'</p></div>'+action('show-alerts','Ver alertas','','secondary')+'</div>'+
 '<div class="grid dashboard-grid">'+card('Movimentações da semana',chart,'','Quantidade de registros por dia')+card('Ações rápidas',quick)+'</div><div class="grid dashboard-grid">'+card('Últimas movimentações',recentHtml,action('nav','Ver histórico','movements'))+card('Compromissos de hoje',agendaHtml,action('nav','Agenda','agenda'))+'</div>'+card('Alertas e vencimentos',alertsHtml,action('show-alerts','Ver todos'));
}
function stock(){
 const list=data.items.filter(i=>match(i.name,i.code,i.category,i.location)&&(!filter||stockState(i)[2]===filter)).sort((a,b)=>a.name.localeCompare(b.name));
 const rows=list.map(i=>[rowInfo(i.name,i.code+' · '+i.category),esc(i.kind),rowInfo(fmtN(i.qty)+' '+i.unit,'Mínimo: '+fmtN(i.minimum)),esc(i.location||'—'),status(...stockState(i).slice(0,2)),buttons(action('move-new','Movimentar',i.id),action('item-edit','Editar',i.id))]);
 return header('Estoque próprio','Controle materiais, ferramentas, equipamentos e saldos.',action('move-new','Movimentar','','secondary')+action('item-new','+ Cadastrar item','','primary'))+'<div class="grid kpis">'+metric('Total de itens',data.items.length,'Cadastros ativos','◫')+metric('Em dia',data.items.filter(i=>stockState(i)[2]==='ok').length,'Acima do mínimo','✓')+metric('Para repor',data.items.filter(i=>stockState(i)[2]==='low').length,'No limite de segurança','!','amber')+metric('Sem estoque',data.items.filter(i=>i.qty<=0).length,'Saldo zerado','–','amber')+'</div><section class="card">'+filt([['ok','Em dia'],['low','Para repor'],['empty','Sem estoque']])+table(['Item','Tipo','Saldo disponível','Local','Situação','Ações'],rows,'Nenhum item encontrado','Cadastre o primeiro material, ferramenta ou equipamento.',action('item-new','+ Cadastrar item','','primary'))+'</section>';
}
function movements(){
 const list=data.moves.filter(m=>match(m.name,m.type,workName(m.work),m.responsible,m.note)&&(!filter||m.type===filter)).sort(byDate);
 const rows=list.map(m=>[rowInfo(m.name||itemName(m.item),m.code),status(m.type,m.delta<0?'warn':'blue'),rowInfo((m.delta>0?'+':'')+fmtN(m.delta)+' '+(m.unit||''),'Saldo: '+fmtN(m.after)),esc(workName(m.work)),rowInfo(df(m.date),m.responsible),esc(m.note||'—'),buttons(action('move-detail','Detalhes',m.id))]);
 return header('Entradas e saídas','Registre movimentações e acompanhe o histórico de estoque.',action('move-new','+ Nova movimentação','','primary'))+'<section class="card">'+filt([['entrada','Entradas'],['saida','Saídas'],['ajuste','Ajustes'],['emprestimo','Empréstimos'],['devolucao','Devoluções']])+table(['Item','Tipo','Quantidade','Destino / origem','Data / responsável','Observação','Ações'],rows,'Nenhuma movimentação','Registre uma entrada, saída ou ajuste.',action('move-new','+ Movimentação','','primary'))+'</section>';
}
function loans(){
 const list=data.loans.filter(l=>match(itemName(l.item),l.responsible,workName(l.work))&&(!filter||loanState(l)[2]===filter)).sort((a,b)=>String(a.due).localeCompare(String(b.due)));
 const rows=list.map(l=>[rowInfo(itemName(l.item),fmtN(l.qty)+' '+(pick(data.items,l.item)?.unit||'')),rowInfo(l.responsible,workName(l.work)),esc(df(l.start)),rowInfo(df(l.due),l.returned?'Devolvido '+df(l.returned):''),status(...loanState(l).slice(0,2)),buttons(action('loan-detail','Detalhes',l.id),...(!l.returned?[action('loan-return','Devolver',l.id)]:[]))]);
 return header('Empréstimos','Controle a retirada e devolução de ferramentas próprias.',action('loan-new','+ Novo empréstimo','','primary'))+'<div class="grid kpis">'+metric('Em aberto',activeLoans().length,'Empréstimos ativos','↪')+metric('A vencer',activeLoans().filter(l=>loanState(l)[2]==='due').length,'Dentro do prazo de alerta','◷','amber')+metric('Atrasados',activeLoans().filter(l=>loanState(l)[2]==='late').length,'Prazo ultrapassado','!','amber')+metric('Devolvidos',data.loans.filter(l=>l.returned).length,'Empréstimos encerrados','✓')+'</div><section class="card">'+filt([['active','Emprestados'],['due','A vencer'],['late','Atrasados'],['returned','Devolvidos']])+table(['Equipamento','Responsável / obra','Retirada','Previsão','Situação','Ações'],rows,'Nenhum empréstimo','O saldo é baixado na retirada e devolvido ao estoque no retorno.',action('loan-new','+ Novo empréstimo','','primary'))+'</section>';
}
function rentals(){
 const list=data.rentals.filter(r=>match(r.name,supplierName(r.supplier),workName(r.work),r.contract)&&(!filter||rentalState(r)[2]===filter)).sort((a,b)=>String(rentalCalc(a).due).localeCompare(String(rentalCalc(b).due)));
 const rows=list.map(r=>{const x=rentalCalc(r);return [rowInfo(r.name,fmtN(r.qty)+' un. · '+supplierName(r.supplier)),esc(workName(r.work)),rowInfo(df(r.start),r.mode==='hour'?'Por hora':r.mode==='day'?'Diária':r.mode==='week'?'Semanal':'Ciclo de 30 dias'),rowInfo(df(x.due),r.mode==='hour'?fmtN(r.hours)+' h registradas':x.periods+' período(s)'),rowInfo(fmtMoney(x.cost),'Pago: '+fmtMoney(r.paid)),status(...rentalState(r).slice(0,2)),buttons(action('rental-detail','Detalhes',r.id),...(!r.returned?[action('rental-edit','Editar',r.id),action('rental-return','Devolver',r.id)]:[]))]});
 return header('Locações de terceiros','Gerencie os equipamentos alugados, prazos, prorrogações e custos.',action('rental-new','+ Nova locação','','primary'))+'<div class="grid kpis">'+metric('Locações ativas',activeRentals().length,'Contratos em andamento','▣')+metric('A vencer',activeRentals().filter(r=>rentalState(r)[2]==='due').length,'Próximo período de cobrança','◷','amber')+metric('Custo previsto',fmtMoney(activeRentals().reduce((n,r)=>n+rentalCalc(r).cost,0)),'Locações ativas','R$')+metric('Valor pago',fmtMoney(data.rentals.reduce((n,r)=>n+Number(r.paid||0),0)),'Todos os contratos','✓')+'</div><section class="card">'+filt([['active','Em andamento'],['due','A vencer'],['late','Atrasados'],['returned','Devolvidos']])+table(['Equipamento / fornecedor','Obra','Retirada','Vencimento atual','Custo previsto','Situação','Ações'],rows,'Nenhuma locação cadastrada','O padrão é um novo período integral a cada 30 dias.',action('rental-new','+ Nova locação','','primary'))+'</section>';
}
function agenda(){
 const d=dateISO(calendarDate);let start,end,title;
 if(calMode==='month'){start=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)).toISOString().slice(0,10);end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10);title=d.toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});}
 else if(calMode==='week'){start=addDays(calendarDate,-dateISO(calendarDate).getUTCDay());end=addDays(start,6);title=df(start)+' – '+df(end);}
 else{start=end=calendarDate;title=df(calendarDate);}
 const ev=data.events.filter(e=>e.date>=start&&e.date<=end).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 let cal='';
 if(calMode!=='day'){
 const first=addDays(start,-dateISO(start).getUTCDay()),last=addDays(end,6-dateISO(end).getUTCDay());cal='<div class="calendar">'+['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(w=>'<div class="weekday">'+w+'</div>').join('');for(let dt=first;dt<=last;dt=addDays(dt,1)){cal+='<div class="day '+(dt===today()?'today':'')+' '+(dt<start||dt>end?'outside':'')+'" data-action="event-new" data-id="'+dt+'" role="button" tabindex="0" aria-label="Novo compromisso em '+df(dt)+'"><span>'+Number(dt.slice(-2))+'</span>'+data.events.filter(e=>e.date===dt).slice(0,4).map(e=>'<div class="cal-event '+(e.done?'done':'')+'">'+esc((e.time?e.time+' ':'')+e.title)+'</div>').join('')+'</div>'}cal+='</div>';
 }
 const rows=ev.map(e=>[rowInfo(e.title,e.type+' · '+e.priority),rowInfo(df(e.date),e.time||'Dia todo'),esc(e.note||'—'),status(e.done?'Concluído':e.date<today()?'Atrasado':'Pendente',e.done?'gray':e.date<today()?'red':'blue'),buttons(action('event-edit','Editar',e.id),action('event-done',e.done?'Reabrir':'Concluir',e.id))]);
 return header('Agenda','Organize seus compromissos, reuniões e tarefas.',action('event-new','+ Novo compromisso','','primary'))+'<div class="tabs">'+[['month','Mês'],['week','Semana'],['day','Dia']].map(x=>'<button class="tab '+(calMode===x[0]?'active':'')+'" data-action="cal-mode" data-id="'+x[0]+'">'+x[1]+'</button>').join('')+'</div><section class="card"><div class="card-head"><h2 style="text-transform:capitalize">'+esc(title)+'</h2><div class="cal-head">'+action('cal-prev','‹')+action('cal-today','Hoje')+action('cal-next','›')+'</div></div>'+cal+table(['Compromisso','Data / horário','Observação','Situação','Ações'],rows,'Nenhum compromisso neste período','Adicione um compromisso para acompanhar.')+'</section>';
}
function suppliers(){const list=data.suppliers.filter(s=>match(s.name,s.contact,s.phone,s.email,s.doc)).sort((a,b)=>a.name.localeCompare(b.name));return header('Fornecedores','Gerencie empresas fornecedoras e locadoras.',action('supplier-new','+ Fornecedor','','primary'))+'<section class="card">'+filt()+table(['Empresa','Contato','Telefone / e-mail','CNPJ / documento','Ações'],list.map(s=>[rowInfo(s.name,s.category),esc(s.contact||'—'),rowInfo(s.phone||'—',s.email),esc(s.doc||'—'),buttons(action('supplier-edit','Editar',s.id))]),'Nenhum fornecedor cadastrado','Cadastre empresas para vincular às locações.',action('supplier-new','+ Fornecedor','','primary'))+'</section>'}
function works(){const list=data.works.filter(w=>match(w.name,w.address,w.responsible));return header('Obras e destinos','Identifique para onde os materiais e equipamentos são enviados.',action('work-new','+ Obra ou destino','','primary'))+'<section class="card">'+filt()+table(['Obra / destino','Local','Responsável','Situação','Ações'],list.map(w=>[rowInfo(w.name,w.note),esc(w.address||'—'),esc(w.responsible||'—'),status(w.status,w.status==='Concluída'?'gray':''),buttons(action('work-edit','Editar',w.id))]),'Nenhuma obra cadastrada','Cadastre obras, setores ou destinos.',action('work-new','+ Obra','','primary'))+'</section>'}
function reportData(){
 if(reportKind==='stock')return {cols:['Código','Item','Tipo','Categoria','Unidade','Saldo','Mínimo','Local','Situação'],rows:data.items.map(i=>[i.code,i.name,i.kind,i.category,i.unit,i.qty,i.minimum,i.location,stockState(i)[0]])};
 if(reportKind==='rentals')return {cols:['Equipamento','Fornecedor','Obra','Retirada','Devolução','Períodos','Valor previsto','Valor pago','Situação'],rows:data.rentals.filter(r=>r.start<=reportEnd&&(!r.returned||r.returned>=reportStart)).map(r=>[r.name,supplierName(r.supplier),workName(r.work),df(r.start),df(r.returned),rentalCalc(r).periods,rentalCalc(r).cost,Number(r.paid||0),rentalState(r)[0]])};
 if(reportKind==='loans')return {cols:['Item','Responsável','Obra','Quantidade','Retirada','Previsão','Devolução','Situação'],rows:data.loans.filter(l=>l.start<=reportEnd&&(!l.returned||l.returned>=reportStart)).map(l=>[itemName(l.item),l.responsible,workName(l.work),l.qty,df(l.start),df(l.due),df(l.returned),loanState(l)[0]])};
 return {cols:['Item','Tipo','Quantidade','Unidade','Saldo','Data','Obra','Responsável','Observação'],rows:data.moves.filter(m=>m.date>=reportStart&&m.date<=reportEnd).sort(byDate).map(m=>[m.name,m.type,m.delta,m.unit,m.after,df(m.date),workName(m.work),m.responsible,m.note])}
}
function reports(){
 const d=reportData();return header('Relatórios','Consulte e exporte informações da operação.',action('export-xlsx','Exportar Excel','','secondary')+action('print','Imprimir / PDF','','primary'))+'<section class="card"><div class="report-filters"><label>Relatório<select id="reportKind">'+[['movements','Movimentações'],['stock','Estoque atual'],['rentals','Locações'],['loans','Empréstimos']].map(x=>option(x[0],x[1],reportKind)).join('')+'</select></label><label>De<input id="reportStart" type="date" value="'+reportStart+'"></label><label>Até<input id="reportEnd" type="date" value="'+reportEnd+'"></label></div><div class="card-head"><h2>'+d.rows.length+' registro(s)</h2><span class="muted">'+esc(reportKind==='stock'?'Estoque atual':df(reportStart)+' a '+df(reportEnd))+'</span></div>'+table(d.cols,d.rows.map(r=>r.map(esc)),'Nenhum registro no período','Altere o filtro ou registre novas operações.')+'</section>';
}
function history(){return header('Histórico','Rastreabilidade das operações realizadas no painel.')+'<section class="card">'+filt()+table(['Data e hora','Operação','Origem'],data.audit.filter(a=>match(a.description,a.source)).map(a=>[esc(stamp(a.date)),esc(a.description),status(a.source,'blue')]),'Nenhuma operação registrada','As alterações realizadas serão listadas aqui.')+'</section>'}
let alexaState=null,alexaCode=null,alexaLoading=false,alexaError='';
const alexaEndpoint=C.url+'/functions/v1/laje-alexa';
async function alexaRPC(actionName,skill=null){
 if(MODE)throw Error('A conexão real está disponível somente na conta autorizada.');
 await refreshSession();
 return await request('/rest/v1/rpc/laje_alexa_owner',{method:'POST',body:JSON.stringify({p_action:actionName,p_skill:skill})},true);
}
async function loadAlexa(){
 if(MODE||alexaLoading)return;
 alexaLoading=true;alexaError='';
 try{alexaState=await alexaRPC('status');if(alexaCode&&(!alexaState.codeExpires||Date.parse(alexaState.codeExpires)<=Date.now()))alexaCode=null}
 catch(e){alexaError='Não foi possível consultar o vínculo. '+e.message}
 finally{alexaLoading=false;if(page==='alexa')render()}
}
async function alexaChange(a,skill=null){
 if(alexaLoading)throw Error('Aguarde a sincronização da Alexa.');
 alexaLoading=true;
 try{const result=await alexaRPC(a,skill);alexaState=result;alexaCode=a==='code'?result.code:null;alexaError='';if(page==='alexa')render();return result}
 finally{alexaLoading=false}
}
function alexa(){
 const cmds=['Alexa, abrir laje engenharia.','Consultar estoque de cimento.','Estoque baixo.','Quais locações estão vencendo?','Empréstimos vencendo.','Agenda de hoje.'];
 if(MODE)return header('Assistente Alexa','Controle por voz no seu Echo Pop.')+card('Conexão protegida','<div class="info-box">Faça login na conta autorizada para configurar a Skill e vincular seu dispositivo. A demonstração nunca acessa a Alexa.</div>')+card('Comandos de consulta',cmds.map(x=>'<div class="list-row"><div class="grow">'+esc(x)+'</div></div>').join(''));
 const a=alexaState||{},linked=a.linked,configured=a.configured,validCode=alexaCode&&a.codeExpires&&Date.parse(a.codeExpires)>Date.now();
 const approvalActive=a.approvalExpires&&Date.parse(a.approvalExpires)>Date.now();
 const state=alexaError?status('Falha na consulta','red'):!alexaState?status('Verificando','gray'):linked?status('Vinculado'):configured?status('Aguardando vínculo','warn'):status('Não configurado','gray');
 const panel='<div class="setting-row"><div><h3>Dispositivo autorizado</h3><p>Amazon Echo Pop · um dispositivo por vez</p></div>'+state+'</div>'+
 (alexaError?'<div class="info-box">'+esc(alexaError)+'</div>':'')+
 '<div class="setting-row"><div><h3>Skill ID</h3><p style="overflow-wrap:anywhere">'+esc(a.skillId||'Copie na Amazon Developer Console')+'</p></div>'+action('alexa-config',configured?'Editar':'Configurar')+'</div>'+
 (configured?'<div class="setting-row"><div><h3>Vincular pelo painel</h3><p>A Alexa fala um número. Você confirma aqui, sem precisar ditar um código.</p></div>'+action('alexa-start-approval',approvalActive?'Reiniciar':'Vincular pelo painel','','primary')+'</div>':'')+
 (approvalActive?'<div class="info-box"><b>Pareamento aberto por 10 minutos.</b><p>Abra a Skill no aparelho que deseja vincular, usando o nome de invocação configurado na Amazon. A Alexa vai falar um número de seis dígitos. Clique em Confirmar número e digite o número que ouviu.</p>'+action('alexa-confirm-approval','Confirmar número','','primary')+'</div>':'')+
 (configured?'<div class="setting-row"><div><h3>Alternativa: código por voz</h3><p>Uso único · válido por 10 minutos</p></div>'+action('alexa-code','Gerar código','','secondary')+'</div>':'')+
 (validCode?'<div class="info-box"><p>Seu código de pareamento</p><b style="font-size:30px;letter-spacing:4px">'+esc(alexaCode)+'</b><p>Abra a Skill e diga “vincular código '+esc(alexaCode)+'”. Não compartilhe o código.</p></div>':'')+
 (linked?'<div class="setting-row"><div><h3>Último acesso</h3><p>'+esc(stamp(a.lastSeen))+'</p></div>'+action('alexa-revoke','Desconectar')+'</div>':'')+
 '<div class="setting-row"><div><h3>Lançamentos por voz</h3><p>Indisponíveis nesta etapa; somente consultas.</p></div>'+status('Protegido','gray')+'</div>'+
 '<div class="info-box">Qualquer pessoa perto do dispositivo vinculado pode ouvir as consultas. Você pode revogar o vínculo a qualquer momento.</div>';
 return header('Assistente Alexa','Vincule a Echo Pop à sua Central de Controle.',action('alexa-refresh','Atualizar status','','secondary'))+'<div class="grid settings-grid">'+card('Conexão da Alexa',panel)+card('Configurar na Amazon','<p class="muted">Crie uma Skill própria em português do Brasil e escolha hospedagem própria.</p><div class="setting-row"><div><h3>Endpoint HTTPS</h3><p style="overflow-wrap:anywhere">'+esc(alexaEndpoint)+'</p></div>'+action('alexa-endpoint','Copiar')+'</div><div class="setting-row"><div><h3>Modelo de voz</h3><p>Importe no editor JSON e compile a Skill.</p></div>'+action('alexa-model','Copiar JSON')+'</div><p><a href="alexa/pt-BR.json" download="pt-BR.json">Baixar modelo de voz (JSON)</a></p><p><a href="https://developer.amazon.com/alexa/console/ask" target="_blank" rel="noopener noreferrer">Abrir Amazon Developer Console</a></p>')+card('Comandos disponíveis',cmds.map(x=>'<div class="list-row"><span class="kpi-icon">◉</span><div class="grow">'+esc(x)+'</div></div>').join(''))+'</div>';
}

function settings(){return header('Configurações','Preferências da Central de Controle.')+'<div class="grid settings-grid">'+card('Alertas e lembretes','<div class="setting-row"><div><h3>Antecedência de alertas</h3><p>Empréstimos e locações próximos do vencimento.</p></div><b>'+esc(data.settings.noticeDays)+' dias</b></div>'+action('settings-edit','Editar antecedência','','secondary')+'<div class="setting-row"><div><h3>Alertas no painel</h3><p>Estoque baixo, vencimentos e agenda.</p></div>'+status('Ativo')+'</div><div class="setting-row"><div><h3>Notificações de navegador</h3><p>Quando o painel está aberto e o navegador permite.</p></div>'+action('notifications','Ativar')+'</div>')+card('Dados e acesso','<div class="setting-row"><div><h3>Armazenamento</h3><p>'+esc(MODE?'Demonstração local, sem sincronização.':'Supabase · acesso restrito por autenticação.')+'</p></div>'+status(MODE?'Demonstração':'Conectado',MODE?'warn':'')+'</div><div class="setting-row"><div><h3>Conta</h3><p>'+esc(MODE?'Nenhuma conta real':user?.email||'Usuário autorizado')+'</p></div></div><div class="setting-row"><div><h3>Backup</h3><p>Exportar uma cópia JSON de todos os registros.</p></div>'+action('backup','Exportar')+'</div>')+'</div>'}
function field(name,label,value='',cfg={}){
 const {type='text',req=false,full=false,placeholder='',min,max,step,opts,readonly=false,maxlength=200}=cfg;
 let content;
 if(opts){content='<select name="'+esc(name)+'" '+(req?'required':'')+'>'+opts.map(v=>option(v[0],v[1],value)).join('')+'</select>'}
 else if(type==='textarea'){content='<textarea name="'+esc(name)+'" maxlength="'+maxlength+'" '+(req?'required':'')+' placeholder="'+esc(placeholder)+'">'+esc(value)+'</textarea>'}
 else if(type==='file'){content='<input type="file" name="'+esc(name)+'" accept="application/pdf,image/jpeg,image/png">'}
 else{content='<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+(req?'required':'')+' '+(readonly?'readonly':'')+' '+(min!==undefined?'min="'+esc(min)+'"':'')+' '+(max!==undefined?'max="'+esc(max)+'"':'')+' '+(step!==undefined?'step="'+esc(step)+'"':'')+' maxlength="'+maxlength+'" placeholder="'+esc(placeholder)+'">'}
 return '<label class="'+(full?'full':'')+'">'+esc(label)+content+'</label>';
}
const optArr=a=>a.map(v=>[v,v]);
const itemOptions=()=>[['','Selecione um item'],...data.items.map(i=>[i.id,i.name+' ('+fmtN(i.qty)+' '+i.unit+' disponível)'])];
const supplierOptions=()=>[['','Selecione o fornecedor'],...data.suppliers.map(s=>[s.id,s.name])];
const workOptions=()=>[['','Não informado'],...data.works.map(w=>[w.id,w.name])];
const textField=(name,label,value='',req=false,full=false)=>field(name,label,value,{req,full});
const numField=(name,label,value=0,min=0,step='.001')=>field(name,label,value,{type:'number',req:true,min,step,max:1000000000});
const dateField=(name,label,value=today(),req=true)=>field(name,label,value,{type:'date',req});
const val=(f,k)=>String(f.get(k)||'').trim();
const number=(f,k,min=0)=>{const n=Number(f.get(k));if(!Number.isFinite(n)||n<min)throw Error('Valor numérico inválido.');return round(n)};
const required=(f,k,label)=>{const v=val(f,k);if(!v)throw Error(label+' é obrigatório.');return v};
function openModal(title,html,save,submit='Salvar'){
 $('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('formError').hidden=true;$('submitModal').textContent=submit;$('submitModal').hidden=!save;$('cancelModal').textContent=save?'Cancelar':'Fechar';dialogSave=save;
 if(!$('modal').open)$('modal').showModal();
}
function closeModal(){if(!busy)$('modal').close()}
$('closeModal').onclick=closeModal;$('cancelModal').onclick=closeModal;
$('modal').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
$('modalForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!dialogSave||busy)return;
 $('formError').hidden=true;$('submitModal').disabled=true;
 try{await dialogSave(new FormData(e.target));$('modal').close()}catch(err){$('formError').textContent=err.message;$('formError').hidden=false;render()}finally{$('submitModal').disabled=false}
});
function detailRows(rows){return '<div class="full">'+rows.map(([label,value])=>'<div class="setting-row"><span class="muted">'+esc(label)+'</span><b style="text-align:right;overflow-wrap:anywhere">'+esc(value??'—')+'</b></div>').join('')+'</div>'}
async function fileFrom(f,k){
 const file=f.get(k);if(!(file instanceof File)||!file.size)return null;
 if(file.size>700000)throw Error('O anexo deve ter no máximo 700 KB.');
 if(!['application/pdf','image/jpeg','image/png'].includes(file.type))throw Error('Use PDF, JPG ou PNG.');
 const src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});
 return {name:file.name,mime:file.type,src};
}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function downloadAttachment(a){if(!a||!['application/pdf','image/jpeg','image/png'].includes(a.mime)||!a.src.startsWith('data:'+a.mime+';base64,'))throw Error('Anexo inválido.');const bytes=Uint8Array.from(atob(a.src.split(',')[1]),c=>c.charCodeAt(0));downloadBlob(new Blob([bytes],{type:a.mime}),a.name)}
function moveRecord(next,i,type,delta,extra={}){
 if(i.qty+delta<-.00001)throw Error('Saldo insuficiente: '+fmtN(i.qty)+' '+i.unit+'.');
 i.qty=round(i.qty+delta);next.moves.unshift({id:id(),item:i.id,name:i.name,code:i.code,unit:i.unit,type,delta:round(delta),after:i.qty,date:extra.date||today(),work:extra.work||'',responsible:extra.responsible||'Administrador',note:extra.note||'',document:extra.document||'',attachment:extra.attachment||null,created:timeNow()});
}
function editItem(key){
 const a=pick(data.items,key)||{},editing=!!a.id;
 openModal(editing?'Editar item':'Cadastrar item',textField('name','Nome do item',a.name||'',true,true)+textField('code','Código / identificação',a.code||'',true)+field('kind','Tipo',a.kind||'Material',{opts:optArr(['Material','Ferramenta','Equipamento']),req:true})+textField('category','Categoria',a.category||'',true)+textField('unit','Unidade de medida',a.unit||'un.',true)+textField('location','Local de armazenamento',a.location||'')+numField('minimum','Estoque mínimo',a.minimum||0)+(editing?'<p class="inline-info">Saldo atual: '+esc(fmtN(a.qty)+' '+a.unit)+'. Use movimentações para ajustar o saldo.</p>':numField('initial','Saldo inicial',0))+field('note','Observações',a.note||'',{type:'textarea',full:true})+field('attachment','Foto opcional (PNG/JPG, até 700 KB)','',{type:'file',full:true}),async f=>{
 const attachment=await fileFrom(f,'attachment');if(attachment&&attachment.mime==='application/pdf')throw Error('Selecione uma imagem PNG ou JPG para o item.');const name=required(f,'name','Nome'),code=required(f,'code','Código');
 await change((editing?'Item atualizado: ':'Item cadastrado: ')+name,n=>{
 if(n.items.some(i=>norm(i.code)===norm(code)&&i.id!==key))throw Error('Já existe um item com esse código.');
 const update={name,code,category:required(f,'category','Categoria'),kind:val(f,'kind'),unit:required(f,'unit','Unidade'),location:val(f,'location'),minimum:number(f,'minimum'),note:val(f,'note'),photo:attachment||a.photo||null};
 if(editing)Object.assign(pick(n.items,key),update);else{const item={id:id(),...update,qty:0,created:timeNow()};n.items.push(item);const x=number(f,'initial');if(x)moveRecord(n,item,'entrada',x,{note:'Saldo inicial do cadastro'});}
 });
 });
}
function editMove(key){
 if(!data.items.length){openModal('Antes de movimentar','<p class="full">Cadastre um item no estoque primeiro.</p>',null);return}
 openModal('Nova movimentação',field('item','Item',key||'',{opts:itemOptions(),req:true,full:true})+field('type','Tipo de movimentação','saida',{opts:[['entrada','Entrada'],['saida','Saída / baixa'],['ajuste','Ajuste de saldo']],req:true})+numField('qty','Quantidade (ou novo saldo para ajuste)',1)+dateField('date','Data')+field('work','Obra / destino / origem','',{opts:workOptions()})+textField('responsible','Responsável','Administrador',true)+textField('document','Documento / referência','')+field('note','Observação','',{type:'textarea',full:true})+field('attachment','Anexo opcional (até 700 KB)','',{type:'file',full:true})+'<p class="inline-info">Ajustes registram a diferença entre o saldo atual e o novo saldo, sem apagar o histórico.</p>',async f=>{
 const attachment=await fileFrom(f,'attachment'),type=val(f,'type'),qty=number(f,'qty',type==='ajuste'?0:.001),key=required(f,'item','Item'),date=required(f,'date','Data');if(date>today())throw Error('A data da movimentação não pode ser futura.');
 await change('Movimentação: '+type+' · '+itemName(key),n=>{const i=pick(n.items,key);if(!i)throw Error('Item não encontrado.');const delta=type==='entrada'?qty:type==='saida'?-qty:qty-i.qty;if(!delta)throw Error('A movimentação não altera o saldo.');moveRecord(n,i,type,delta,{date,work:val(f,'work'),responsible:required(f,'responsible','Responsável'),note:val(f,'note'),document:val(f,'document'),attachment});});
 });
}
function editLoan(){
 const eligible=data.items.filter(i=>i.kind!=='Material'&&i.qty>0);if(!eligible.length){openModal('Novo empréstimo','<p class="full">Cadastre uma ferramenta ou equipamento com saldo disponível no estoque antes de emprestar.</p>',null);return}
 openModal('Novo empréstimo',field('item','Ferramenta ou equipamento','',{opts:[['','Selecione'],...eligible.map(i=>[i.id,i.name+' ('+fmtN(i.qty)+' disponível)'])],req:true,full:true})+numField('qty','Quantidade',1,.001)+textField('responsible','Responsável pela retirada','',true)+dateField('start','Data de retirada')+dateField('due','Previsão de devolução',addDays(today(),7))+field('work','Obra / destino','',{opts:workOptions(),full:true})+field('note','Observação','',{type:'textarea',full:true}),async f=>{
 const start=required(f,'start','Retirada'),due=required(f,'due','Devolução');if(start>today())throw Error('Retirada futura não permitida.');if(due<start)throw Error('Devolução não pode ser anterior à retirada.');
 const key=required(f,'item','Equipamento'),qty=number(f,'qty',.001),responsible=required(f,'responsible','Responsável'),work=val(f,'work'),note=val(f,'note');
 await change('Empréstimo: '+itemName(key),n=>{const i=pick(n.items,key);if(!i||i.kind==='Material')throw Error('Selecione ferramenta ou equipamento.');moveRecord(n,i,'emprestimo',-qty,{date:start,work,responsible,note});n.loans.push({id:id(),item:key,qty,responsible,work,start,due,note,returned:null,created:timeNow()})});
 });
}
function returnLoan(key){const l=pick(data.loans,key);if(!l||l.returned)return;openModal('Registrar devolução',detailRows([['Equipamento',itemName(l.item)],['Quantidade',fmtN(l.qty)],['Responsável',l.responsible]])+dateField('date','Data de devolução')+field('note','Observação','',{type:'textarea',full:true}),async f=>{const date=required(f,'date','Data');if(date<l.start||date>today())throw Error('Verifique a data de devolução.');await change('Devolução de empréstimo: '+itemName(l.item),n=>{const x=pick(n.loans,key);if(!x||x.returned)throw Error('Empréstimo já encerrado.');const item=pick(n.items,x.item);moveRecord(n,item,'devolucao',x.qty,{date,work:x.work,responsible:x.responsible,note:val(f,'note')});x.returned=date;x.returnNote=val(f,'note')})},'Confirmar devolução')}
function editRental(key){
 const r=pick(data.rentals,key)||{},editing=!!r.id;if(!data.suppliers.length){openModal('Nova locação','<p class="full">Cadastre o fornecedor primeiro, em Fornecedores.</p><div class="full">'+action('supplier-from-rental','+ Cadastrar fornecedor','','primary')+'</div>',null);return}
 openModal(editing?'Editar locação':'Nova locação',textField('name','Nome do equipamento',r.name||'',true,true)+field('supplier','Fornecedor',r.supplier||'',{opts:supplierOptions(),req:true})+field('work','Obra / destino',r.work||'',{opts:workOptions()})+numField('qty','Quantidade de equipamentos',r.qty||1,1,'1')+textField('contract','Número do contrato',r.contract||'')+dateField('start','Data de retirada',r.start||today())+field('mode','Modalidade de cobrança',r.mode||'month',{opts:[['month','30 dias (padrão)'],['day','Diária'],['week','Semanal'],['hour','Por hora']],req:true})+numField('rate','Valor por equipamento e período (R$)',r.rate||0,0,'.01')+numField('hours','Horas acumuladas (se por hora)',r.hours||0,0,'.01')+dateField('due','Previsão para locação por hora',r.due||addDays(today(),30),false)+numField('paid','Valor já pago (R$)',r.paid||0,0,'.01')+numField('extra','Acréscimos (R$)',r.extra||0,0,'.01')+numField('discount','Descontos (R$)',r.discount||0,0,'.01')+field('note','Observação / condições',r.note||'',{type:'textarea',full:true})+field('attachment','Contrato / comprovante (até 700 KB)','',{type:'file',full:true})+'<div class="info-box full">A cobrança padrão é por ciclos completos. Quando passar o último dia de cada período, um novo período de cobrança é contabilizado automaticamente. Para hora, informe as horas acumuladas e uma previsão de devolução.</div>',async f=>{
 const attachment=await fileFrom(f,'attachment'),start=required(f,'start','Retirada'),mode=val(f,'mode');if(start>today())throw Error('Retirada futura não permitida.');const due=val(f,'due');if(mode==='hour'&&(!due||due<start))throw Error('Defina uma previsão válida para a locação por hora.');
 const name=required(f,'name','Equipamento'),qty=number(f,'qty',1);if(!Number.isInteger(qty))throw Error('A quantidade de equipamentos deve ser inteira.');
 const fields={name,supplier:required(f,'supplier','Fornecedor'),work:val(f,'work'),qty,contract:val(f,'contract'),start,mode,rate:number(f,'rate'),hours:number(f,'hours'),due,paid:number(f,'paid'),extra:number(f,'extra'),discount:number(f,'discount'),note:val(f,'note'),attachment:attachment||r.attachment||null};
 await change((editing?'Locação atualizada: ':'Locação registrada: ')+name,n=>{if(editing){const rr=pick(n.rentals,key);if(rr.returned)throw Error('Locação já encerrada.');Object.assign(rr,fields);}else n.rentals.push({id:id(),...fields,created:timeNow(),returned:null})})
 });
}
function returnRental(key){const r=pick(data.rentals,key);if(!r||r.returned)return;openModal('Encerrar locação',detailRows([['Equipamento',r.name],['Fornecedor',supplierName(r.supplier)],['Custo previsto até hoje',fmtMoney(rentalCalc(r).cost)]])+dateField('date','Data efetiva de devolução')+numField('paid','Valor total efetivamente pago (R$)',r.paid||0,0,'.01')+(r.mode==='hour'?numField('hours','Horas finais',r.hours||0,0,'.01'):'')+field('note','Observação da devolução','',{type:'textarea',full:true})+'<p class="inline-info">O valor previsto será recalculado pela data efetiva de devolução. O valor pago permanece separado.</p>',async f=>{const date=required(f,'date','Devolução');if(date<r.start||date>today())throw Error('Verifique a data da devolução.');await change('Locação devolvida: '+r.name,n=>{const x=pick(n.rentals,key);if(x.returned)throw Error('Locação já encerrada.');x.returned=date;x.paid=number(f,'paid');if(r.mode==='hour')x.hours=number(f,'hours');x.returnNote=val(f,'note')})},'Confirmar devolução')}
function rentalDetails(key){const r=pick(data.rentals,key);if(!r)return;const x=rentalCalc(r);let hist='';if(r.mode!=='hour'){const cycle=r.mode==='day'?1:r.mode==='week'?7:30;const max=Math.min(x.periods,100);hist='<div class="full"><h3 style="margin:12px 0">Períodos de cobrança</h3>'+table(['Período','Início','Fim','Valor'],Array.from({length:max},(_,j)=>{let i=x.periods-max+j;return [esc(i+1),esc(df(addDays(r.start,i*cycle))),esc(df(addDays(r.start,(i+1)*cycle-1))),esc(fmtMoney(r.rate*r.qty))]}))+(x.periods>100?'<p class="muted">Exibindo os últimos 100 períodos.</p>':'')+'</div>'}openModal('Detalhes da locação',detailRows([['Equipamento',r.name],['Fornecedor',supplierName(r.supplier)],['Obra',workName(r.work)],['Contrato',r.contract||'—'],['Retirada',df(r.start)],['Vencimento atual',df(x.due)],['Devolução efetiva',df(r.returned)],['Custo previsto',fmtMoney(x.cost)],['Valor pago',fmtMoney(r.paid)],['Observação',r.note||'—']])+hist+(r.attachment?'<div class="full">'+action('attachment-rental','Baixar anexo',key)+'</div>':''),null)}
function editEvent(key=''){
 const e=pick(data.events,key)||{},editing=!!e.id;
 openModal(editing?'Editar compromisso':'Novo compromisso',textField('title','Título',e.title||'',true,true)+field('type','Tipo',e.type||'Compromisso',{opts:optArr(['Compromisso','Reunião','Tarefa']),req:true})+field('priority','Prioridade',e.priority||'Normal',{opts:optArr(['Normal','Alta','Urgente'])})+dateField('date','Data',e.date||(/^\d{4}-\d{2}-\d{2}$/.test(key)?key:today()))+field('time','Horário',e.time||'',{type:'time'})+field('note','Observações',e.note||'',{type:'textarea',full:true}),async f=>{const title=required(f,'title','Título');await change((editing?'Compromisso atualizado: ':'Compromisso criado: ')+title,n=>{const fields={title,type:val(f,'type'),priority:val(f,'priority'),date:required(f,'date','Data'),time:val(f,'time'),note:val(f,'note')};if(editing)Object.assign(pick(n.events,key),fields);else n.events.push({id:id(),done:false,...fields,created:timeNow()})})});
}
function editSupplier(key){
 const s=pick(data.suppliers,key)||{},editing=!!s.id;
 openModal(editing?'Editar fornecedor':'Cadastrar fornecedor',textField('name','Nome da empresa',s.name||'',true,true)+textField('doc','CNPJ / documento',s.doc||'')+textField('category','Categoria',s.category||'')+textField('contact','Responsável / contato',s.contact||'')+field('phone','Telefone / WhatsApp',s.phone||'',{type:'tel'})+field('email','E-mail',s.email||'',{type:'email',full:true})+field('note','Observações',s.note||'',{type:'textarea',full:true}),async f=>{const name=required(f,'name','Nome');await change((editing?'Fornecedor atualizado: ':'Fornecedor cadastrado: ')+name,n=>{const fields={name,doc:val(f,'doc'),category:val(f,'category'),contact:val(f,'contact'),phone:val(f,'phone'),email:val(f,'email'),note:val(f,'note')};if(editing)Object.assign(pick(n.suppliers,key),fields);else n.suppliers.push({id:id(),...fields,created:timeNow()})})});
}
function editWork(key){
 const x=pick(data.works,key)||{},editing=!!x.id;
 openModal(editing?'Editar obra / destino':'Nova obra / destino',textField('name','Nome',x.name||'',true,true)+textField('address','Endereço / localização',x.address||'',false,true)+textField('responsible','Responsável',x.responsible||'')+field('status','Situação',x.status||'Ativa',{opts:optArr(['Ativa','Concluída','Pausada'])})+field('note','Observações',x.note||'',{type:'textarea',full:true}),async f=>{const name=required(f,'name','Nome');await change((editing?'Obra atualizada: ':'Obra cadastrada: ')+name,n=>{const fields={name,address:val(f,'address'),responsible:val(f,'responsible'),status:val(f,'status'),note:val(f,'note')};if(editing)Object.assign(pick(n.works,key),fields);else n.works.push({id:id(),...fields,created:timeNow()})})});
}
function showAlerts(){const a=allAlerts();openModal('Alertas e vencimentos','<div class="full">'+(a.length?a.map(x=>'<div class="list-row"><span class="kpi-icon amber">!</span><div class="grow">'+rowInfo(x.title,x.detail)+'</div>'+action('nav','Ver',x.page)+'</div>').join(''):empty('Tudo em dia','Nenhuma pendência que requeira atenção.'))+'</div>',null)}
function seed(){
 if(!MODE)return;
 if(data.items.length||data.rentals.length||data.events.length||data.moves.length){notify('A demonstração já tem registros. Nenhum dado foi substituído.');return}
 const t=today();change('Exemplos de demonstração carregados',n=>{
 const w={id:id(),name:'Obra demonstrativa',address:'Santarém',responsible:'Equipe de obra',status:'Ativa',note:''};n.works.push(w);
 const s={id:id(),name:'Locadora exemplo',category:'Locação',contact:'Comercial',phone:'',email:'',doc:'',note:''};n.suppliers.push(s);
 for(const [name,code,kind,category,unit,qty,minimum] of [['Cimento CP II','MAT-001','Material','Insumos','saco',38,10],['Areia média','MAT-002','Material','Insumos','m³',4,5],['Furadeira de impacto','FER-001','Ferramenta','Elétricas','un.',3,1],['Parafusadeira','FER-002','Ferramenta','Elétricas','un.',2,1],['Disco de corte','MAT-003','Material','Consumíveis','un.',0,4]]){const i={id:id(),name,code,kind,category,unit,qty:0,minimum,location:'Almoxarifado',note:''};n.items.push(i);if(qty)moveRecord(n,i,'entrada',qty,{date:addDays(t,-4),note:'Exemplo'});}
 const i=n.items[0];moveRecord(n,i,'saida',-5,{date:addDays(t,-2),work:w.id,note:'Demonstração'});const tool=n.items[2];moveRecord(n,tool,'emprestimo',-1,{date:addDays(t,-5),work:w.id,responsible:'Equipe',note:'Exemplo'});n.loans.push({id:id(),item:tool.id,qty:1,start:addDays(t,-5),due:addDays(t,2),work:w.id,responsible:'Equipe',returned:null,note:''});
 n.rentals.push({id:id(),name:'Betoneira 400 L',supplier:s.id,work:w.id,qty:1,contract:'DEMO-001',start:addDays(t,-27),mode:'month',rate:750,hours:0,paid:750,extra:0,discount:0,note:'Dado fictício',returned:null},{id:id(),name:'Andaime tubular',supplier:s.id,work:w.id,qty:3,contract:'DEMO-002',start:addDays(t,-38),mode:'month',rate:120,hours:0,paid:360,extra:0,discount:0,note:'Dado fictício',returned:null});
 n.events.push({id:id(),title:'Conferir materiais',type:'Tarefa',date:t,time:'09:00',priority:'Normal',done:false,note:''},{id:id(),title:'Acompanhar devolução',type:'Compromisso',date:addDays(t,2),time:'14:00',priority:'Alta',done:false,note:''});
 }).catch(e=>notify(e.message,true))
}
function xmlEsc(x){return String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'')}
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
function zip(files){
 const enc=new TextEncoder(),locals=[],central=[];let offset=0;
 for(const [name,content] of Object.entries(files)){
 const n=enc.encode(name),b=enc.encode(content),crc=crc32(b),local=new Uint8Array(30+n.length+b.length),v=new DataView(local.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);local.set(n,30);local.set(b,30+n.length);locals.push(local);
 const cen=new Uint8Array(46+n.length),cv=new DataView(cen.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,b.length,true);cv.setUint32(24,b.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);cen.set(n,46);central.push(cen);offset+=local.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,central.reduce((a,b)=>a+b.length,0),true);v.setUint32(16,offset,true);
 return new Blob([...locals,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function exportXlsx(){
 const d=reportData(),rows=[d.cols,...d.rows],sheet=rows.map((r,j)=>'<row r="'+(j+1)+'">'+r.map((v,i)=>{const col=String.fromCharCode(65+i),ref=col+(j+1);return typeof v==='number'&&Number.isFinite(v)?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEsc(v)+'</t></is></c>'}).join('')+'</row>').join('');
 const files={'[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Relatório" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>'+d.cols.map((c,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.max(15,Math.min(42,c.length+10))+'" customWidth="1"/>').join('')+'</cols><sheetData>'+sheet+'</sheetData></worksheet>'};downloadBlob(zip(files),'Laje-relatorio-'+reportKind+'-'+today()+'.xlsx');notify('Relatório Excel exportado.');
}
async function perform(a,key){
 try{switch(a){
 case 'nav':closeModal();go(key);break;
 case 'item-new':editItem();break;case 'item-edit':editItem(key);break;case 'move-new':editMove(key);break;
 case 'move-detail':{const m=pick(data.moves,key);if(!m)break;openModal('Detalhes da movimentação',detailRows([['Item',m.name],['Tipo',m.type],['Quantidade',fmtN(m.delta)+' '+m.unit],['Saldo após lançamento',fmtN(m.after)],['Data',df(m.date)],['Responsável',m.responsible],['Destino',workName(m.work)],['Documento',m.document||'—'],['Observação',m.note||'—']])+(m.attachment?'<div class="full">'+action('attachment-move','Baixar anexo',key)+'</div>':''),null);break}
 case 'attachment-move':downloadAttachment(pick(data.moves,key)?.attachment);break;case 'attachment-rental':downloadAttachment(pick(data.rentals,key)?.attachment);break;
 case 'loan-new':editLoan();break;case 'loan-return':returnLoan(key);break;case 'loan-detail':{const l=pick(data.loans,key);openModal('Detalhes do empréstimo',detailRows([['Equipamento',itemName(l.item)],['Responsável',l.responsible],['Obra / destino',workName(l.work)],['Quantidade',fmtN(l.qty)],['Retirada',df(l.start)],['Devolução prevista',df(l.due)],['Devolução efetiva',df(l.returned)],['Observação',l.note||'—']]),null);break}
 case 'rental-new':editRental();break;case 'rental-edit':editRental(key);break;case 'rental-detail':rentalDetails(key);break;case 'rental-return':returnRental(key);break;
 case 'supplier-new':editSupplier();break;case 'supplier-edit':editSupplier(key);break;case 'supplier-from-rental':closeModal();go('suppliers');editSupplier();break;
 case 'work-new':editWork();break;case 'work-edit':editWork(key);break;
 case 'event-new':editEvent(key);break;case 'event-edit':editEvent(key);break;
 case 'event-done':await change('Situação do compromisso alterada: '+pick(data.events,key)?.title,n=>{const e=pick(n.events,key);e.done=!e.done});break;
 case 'cal-mode':calMode=key;render();break;case 'cal-today':calendarDate=today();render();break;
 case 'cal-prev':case 'cal-next':{const delta=a==='cal-prev'?-1:1;if(calMode==='month'){const d=dateISO(calendarDate);calendarDate=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+delta,1)).toISOString().slice(0,10)}else calendarDate=addDays(calendarDate,delta*(calMode==='week'?7:1));render();break}
 case 'show-alerts':showAlerts();break;case 'settings-edit':openModal('Editar antecedência dos alertas',numField('days','Dias de antecedência',data.settings.noticeDays,0,1),async f=>{const v=number(f,'days');if(!Number.isInteger(v)||v>60)throw Error('Informe de 0 a 60 dias.');await change('Antecedência dos alertas atualizada',n=>n.settings.noticeDays=v)});break;
 case 'alexa-refresh':await loadAlexa();break;
 case 'alexa-config':openModal('Configurar Skill Alexa',textField('skill','Skill ID',alexaState?.skillId||'',true,true)+'<p class="muted full">Copie o identificador amzn1.ask.skill... da Amazon. Alterar a Skill desconecta o dispositivo anterior.</p>',async f=>{await alexaChange('configure',required(f,'skill','Skill ID'));notify('Skill configurada.')});break;
 case 'alexa-start-approval':await alexaChange('start_approval');notify('Abra a Skill e ouça o número de confirmação.');break;
 case 'alexa-confirm-approval':openModal('Confirmar dispositivo',field('challenge','Número de seis dígitos falado pela Alexa','',{req:true,full:true,maxlength:6,placeholder:'000000'})+'<p class="muted full">Confirme apenas o número recebido no aparelho que deseja vincular.</p>',async f=>{const code=required(f,'challenge','Número').trim();if(!/^[0-9]{6}$/.test(code))throw Error('Digite os seis dígitos.');const result=await alexaChange('approve',code);if(result.approvalError)throw Error(result.approvalError);if(!result.linked)throw Error('Não foi possível confirmar o dispositivo.');notify('Alexa vinculada! Abra a Skill novamente.')},'Confirmar');break;
 case 'alexa-code':await alexaChange('code');notify('Código de pareamento gerado.');break;
 case 'alexa-revoke':openModal('Desconectar Alexa','<p class="full">Revogar o acesso por voz deste dispositivo? Você poderá vinculá-lo novamente com outro código.</p>',async()=>{await alexaChange('revoke');notify('Dispositivo desconectado.');},'Desconectar');break;
 case 'alexa-endpoint':await navigator.clipboard.writeText(alexaEndpoint);notify('Endpoint copiado.');break;
 case 'alexa-model':{const r=await fetch('alexa/pt-BR.json');if(!r.ok)throw Error('Modelo indisponível.');await navigator.clipboard.writeText(await r.text());notify('Modelo JSON copiado.');break;}
 case 'notifications':if(!('Notification' in window))notify('Notificações não disponíveis neste navegador.',true);else{const p=await Notification.requestPermission();notify(p==='granted'?'Notificações habilitadas enquanto o painel está aberto.':'Permissão não concedida.',p!=='granted');if(p==='granted')notifyPending(true)}break;
 case 'backup':downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'Laje-backup-'+today()+'.json');notify('Backup exportado.');break;
 case 'export-xlsx':exportXlsx();break;case 'print':window.print();break;case 'seed':seed();break;
 default:break;
 }}catch(e){notify(e.message,true)}
}
document.addEventListener('click',e=>{const p=e.target.closest('[data-page]');if(p){go(p.dataset.page);return}const a=e.target.closest('[data-action]');if(a)perform(a.dataset.action,a.dataset.id||'')});
document.addEventListener('keydown',e=>{if(e.target.matches('.day')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();perform('event-new',e.target.dataset.id)}});
document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;render(true)}});
document.addEventListener('change',e=>{if(e.target.id==='filter'){filter=e.target.value;render()}else if(e.target.id==='reportKind'){reportKind=e.target.value;render()}else if(e.target.id==='reportStart'||e.target.id==='reportEnd'){const a=$('reportStart').value,b=$('reportEnd').value;if(!a||!b||a>b){notify('Informe um período válido.',true);render();return}reportStart=a;reportEnd=b;render()}});
$('alerts').onclick=showAlerts;
let notified=new Set();
function notifyPending(force=false){if(MODE||!('Notification'in window)||Notification.permission!=='granted')return;for(const a of allAlerts()){const key=today()+a.title+a.detail;if(force||!notified.has(key)){notified.add(key);try{new Notification('Laje Engenharia · '+a.title,{body:a.detail})}catch{}}}}
setInterval(()=>{if(!MODE&&user&&!$('app').hidden){sync(true);notifyPending()}},60000);
init();
