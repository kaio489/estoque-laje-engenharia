'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const makeEl=()=>({addEventListener(){},focus(){},setSelectionRange(){},classList:{add(){},remove(){}},hidden:true,open:false,innerHTML:'',textContent:'',value:''});
const els=new Map();
const localMemory={};const c={console,URL,URLSearchParams,Date,Intl,Math,Number,String,Array,Object,JSON,Set,Map,Promise,TextEncoder,Uint8Array,DataView,Blob,structuredClone,crypto:crypto.webcrypto,location:{search:'?demo=1',pathname:'/',origin:'http://localhost'},document:{getElementById(s){if(!els.has(s))els.set(s,makeEl());return els.get(s)},addEventListener(){}},window:{LAJE_CONFIG:{},scrollTo(){}},localStorage:{setItem(k,v){localMemory[k]=v},getItem(k){return localMemory[k]||null}},setInterval(){},clearTimeout(){},setTimeout(){},sessionStorage:{setItem(){},getItem(){return null}},FormData,File};
vm.createContext(c);vm.runInContext(fs.readFileSync('laje.js','utf8').replace(/\ninit\(\);\s*$/,'\n'),c);
const js=s=>vm.runInContext(s,c);
const r=js('rentalCalc({start:"2026-01-01",mode:"month",qty:2,rate:500,paid:0},"2026-01-30")');assert.equal(r.periods,1);assert.equal(r.due,'2026-01-30');assert.equal(r.cost,1000);
const r2=js('rentalCalc({start:"2026-01-01",mode:"month",qty:2,rate:500},"2026-01-31")');assert.equal(r2.periods,2);assert.equal(r2.due,'2026-03-01');assert.equal(r2.cost,2000);
const r3=js('rentalCalc({start:"2026-01-01",returned:"2026-01-20",mode:"month",qty:1,rate:500},"2026-03-31")');assert.equal(r3.cost,500);
const r4=js('rentalCalc({start:"2026-01-01",mode:"hour",qty:2,rate:100,hours:3.5,extra:20,discount:10,due:"2026-01-04"},"2026-01-04")');assert.equal(r4.cost,710);
assert.equal(js('rentalCalc({start:"2026-01-01",mode:"week",qty:1,rate:100},"2026-01-08").periods'),2);
assert.equal(js('rentalCalc({start:"2026-01-01",mode:"day",qty:1,rate:100},"2026-01-03").periods'),3);
js('data=blank(); data.items.push({id:"x",name:"Furadeira",code:"A",kind:"Ferramenta",category:"Ferramentas",unit:"un.",qty:5,minimum:1,location:"Estoque"}); moveRecord(data,data.items[0],"saida",-3,{date:today(),responsible:"Teste"});');
assert.equal(js('data.items[0].qty'),2);assert.equal(js('data.moves[0].after'),2);assert.equal(js('data.moves[0].delta'),-3);
assert.throws(()=>js('moveRecord(data,data.items[0],"saida",-3)'),/Saldo insuficiente/);
js('moveRecord(data,data.items[0],"emprestimo",-1);moveRecord(data,data.items[0],"devolucao",1)');
assert.equal(js('data.items[0].qty'),2);
for(const page of ['dashboard','stock','movements','loans','rentals','agenda','suppliers','works','reports','history','alexa','settings']){
 const html=js('page='+JSON.stringify(page)+';render();$("main").innerHTML');
 assert.ok(html.length>100,page);assert.ok(html.includes('<h1>'),page);
}
assert.equal(js('esc("<img onerror=alert(1)>")'),'&lt;img onerror=alert(1)&gt;');
js('data=blank();');const backup=js('zip({"test.txt":"teste"})');
(async()=>{fs.writeFileSync('/tmp/laje-zip-test.zip',Buffer.from(await backup.arrayBuffer()));await js('change("Teste de persistência",n=>n.works.push({id:"w",name:"Obra teste",status:"Ativa"}))');assert.equal(JSON.parse(localMemory['laje-central-demo-v1']).works[0].name,'Obra teste');const xlsx=js('let outBlob; downloadBlob=(b)=>{outBlob=b}; reportKind="stock"; data.items.push({id:"x2",name:"Parafuso",code:"P-01",kind:"Material",category:"Fixação",unit:"un.",qty:10,minimum:2,location:"Estoque"}); exportXlsx(); outBlob');fs.writeFileSync('/tmp/laje-test-report.xlsx',Buffer.from(await xlsx.arrayBuffer()));console.log('PASS: cálculo de 30 dias, renovação da data, devolução, diária/semanal/hora, estoque, saldo insuficiente, empréstimo/devolução, 12 módulos, HTML escapado, persistência local e arquivo ZIP.');})().catch(e=>{console.error(e);process.exitCode=1});
