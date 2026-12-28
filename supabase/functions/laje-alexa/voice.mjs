const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const day = at => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
const addDays=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
const days=(a,b)=>Math.round((new Date(b+'T12:00:00Z')-new Date(a+'T12:00:00Z'))/86400000);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'));
const fmt=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:3});
const spokenDate=d=>validDate(d)?new Date(d+'T12:00:00Z').toLocaleDateString('pt-BR',{timeZone:'UTC',day:'numeric',month:'long'}):'sem data';
const clean=s=>String(s??'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,120);
const list=(rows,render)=>rows.slice(0,5).map(render).join('. ')+(rows.length>5?'. E mais '+(rows.length-5)+'. Consulte o painel para ver todos.':'.');
export function answer(intent,slots,d,at=new Date()){
 const now=day(at), notice=Math.max(0,Math.min(60,Number(d.noticeDays??5)||0));
 const items=d.items??[], loans=d.loans??[], rentals=d.rentals??[], events=d.events??[];
 if(intent==='EstoqueIntent'){
  const term=norm(slots?.item?.value);
  if(!term)return 'Qual item você quer consultar? Diga, por exemplo, consultar estoque de cimento.';
  let found=items.filter(i=>norm(i.name)===term||norm(i.code)===term);
  if(!found.length)found=items.filter(i=>norm(i.name).includes(term)||norm(i.code).includes(term));
  if(!found.length)return 'Não encontrei '+clean(slots.item.value)+' no estoque.';
  if(found.length>1)return 'Encontrei '+found.length+' itens. Especifique o nome ou código. '+list(found,i=>clean(i.name));
  const i=found[0];return 'Há '+fmt(i.qty)+' '+clean(i.unit)+' de '+clean(i.name)+' disponíveis.'+(Number(i.qty)<=Number(i.minimum)?' Atenção, o estoque está no mínimo ou abaixo.':'');
 }
 if(intent==='EstoqueBaixoIntent'){
  const low=items.filter(i=>Number(i.qty)<=Number(i.minimum));
  return low.length?(low.length===1?'Há um item com estoque baixo ou zerado. ':'Há '+low.length+' itens com estoque baixo ou zerado. ')+list(low,i=>clean(i.name)+', '+fmt(i.qty)+' '+clean(i.unit)):'Nenhum item está com estoque baixo.';
 }
 if(intent==='AgendaIntent'){
  const rows=events.filter(e=>!e.done&&e.date===now).sort((a,b)=>String(a.time??'').localeCompare(String(b.time??'')));
  return rows.length?(rows.length===1?'Você tem um compromisso hoje. ':'Você tem '+rows.length+' compromissos hoje. ')+list(rows,e=>clean(e.title)+(e.time?' às '+clean(e.time):'')):'Não há compromissos pendentes para hoje.';
 }
 if(intent==='LocacoesIntent'){
  const rows=rentals.filter(r=>!r.returned).map(r=>{
   if(!validDate(r.start))return null;
   const cycle=r.mode==='day'?1:r.mode==='week'?7:30;
   const due=r.mode==='hour'?r.due:addDays(r.start,Math.max(1,Math.floor(Math.max(0,days(r.start,now))/cycle)+1)*cycle-1);
   return validDate(due)&&days(now,due)<=notice?{...r,due}:null;
  }).filter(Boolean).sort((a,b)=>a.due.localeCompare(b.due));
  return rows.length?(rows.length===1?'Há uma locação próxima do vencimento ou vencida. ':'Há '+rows.length+' locações próximas do vencimento ou vencidas. ')+list(rows,r=>clean(r.name)+', '+spokenDate(r.due)):'Nenhuma locação vence nos próximos '+notice+' dias.';
 }
 if(intent==='EmprestimosIntent'){
  const rows=loans.filter(l=>!l.returned&&validDate(l.due)&&days(now,l.due)<=notice).sort((a,b)=>a.due.localeCompare(b.due));
  return rows.length?(rows.length===1?'Há um empréstimo próximo do prazo ou atrasado. ':'Há '+rows.length+' empréstimos próximos do prazo ou atrasados. ')+list(rows,l=>clean(items.find(i=>i.id===l.item)?.name??'Equipamento')+', '+spokenDate(l.due)):'Nenhum empréstimo próximo do vencimento ou atrasado.';
 }
 return 'Você pode consultar estoque, estoque baixo, locações, empréstimos e compromissos de hoje.';
}
