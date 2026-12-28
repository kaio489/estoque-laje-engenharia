import { verifyAmazon } from "./verify.mjs";
import { answer } from "./voice.mjs";

const end=(text:string,status=200,keep=false)=>new Response(JSON.stringify({
 version:"1.0",
 response:{outputSpeech:{type:"PlainText",text:text.slice(0,2500)},shouldEndSession:!keep,...(keep?{reprompt:{outputSpeech:{type:"PlainText",text:"O que você deseja consultar?"}}}:{})}
}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const reject=(status=400,stage="unknown")=>{
 console.warn("[laje-alexa] rejected",stage,status);
 return new Response("Invalid request",{status,headers:{"Cache-Control":"no-store"}});
};
const bytes=new TextEncoder();
const hex=(a:ArrayBuffer)=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,"0")).join("");
async function machine(skill:string,device:string,action:string,code:string|null=null){
 const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)throw Error("Configuration unavailable");
 const r=await fetch(url+"/rest/v1/rpc/laje_alexa_machine",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_skill:skill,p_device:device,p_action:action,p_code:code}),signal:AbortSignal.timeout(3500)});
 if(!r.ok)throw Error("Database unavailable");
 return await r.json();
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return reject(405,"method");
 const cert=req.headers.get("signaturecertchainurl"),sig=req.headers.get("signature-256");
 if(!cert||!sig||sig.length>2048||cert.length>512)return reject(400,!cert?"missing_certificate_header":!sig?"missing_sha256_header":"header_size");
 let stage="certificate_url";
 try{
  // Explicit canonical allowlist before SDK downloads any URL.
  const u=new URL(cert);if(u.protocol!=="https:"||u.hostname!=="s3.amazonaws.com"||(u.port&&u.port!=="443")||u.username||u.password||!/^\/echo\.api\/[a-zA-Z0-9._/-]+$/.test(u.pathname)||u.search||u.hash)return reject(400,"certificate_url");
  stage="body";const raw=await req.text();if(raw.length>100000)return reject(413,"body_size");
  // Verify current request time before potentially downloading a certificate.
  stage="timestamp";const parsed=JSON.parse(raw);
  if(!Number.isFinite(Date.parse(parsed?.request?.timestamp))||Math.abs(Date.now()-Date.parse(parsed.request.timestamp))>150000)return reject(400,"timestamp_outside_window");
  // Trust chain, exact SAN, validity and RSA-SHA256 over original body.
  stage="signature";await verifyAmazon(raw,cert,sig);
  stage="identity";
  const env=JSON.parse(raw),request=env.request,system=env.context?.System;
  const skill=system?.application?.applicationId, user=system?.user?.userId, device=system?.device?.deviceId;
  if(typeof skill!=="string"||!/^amzn1\.ask\.skill\.[0-9a-f-]{36}$/i.test(skill)||typeof user!=="string"||!user||typeof device!=="string"||!device||user.length>1024||device.length>1024)return reject(400,"identity_fields");
  if(env.session?.application?.applicationId&&env.session.application.applicationId!==skill)return reject(400,"session_skill_mismatch");
  if(Math.abs(Date.now()-Date.parse(request?.timestamp))>150000||!Number.isFinite(Date.parse(request?.timestamp)))return reject(400,"timestamp_outside_window");
  stage="device_hash";const identity=hex(await crypto.subtle.digest("SHA-256",bytes.encode(JSON.stringify([skill,user,device]))));
  if(request.type==="SessionEndedRequest")return new Response(JSON.stringify({version:"1.0",response:{}}),{headers:{"Content-Type":"application/json"}});
  if(!["LaunchRequest","IntentRequest"].includes(request.type))return reject(400,"unsupported_request_type");
  const name=request.intent?.name,slots=request.intent?.slots;
  const knownIntents=new Set(["VincularIntent","EstoqueIntent","EstoqueBaixoIntent","LocacoesIntent","EmprestimosIntent","AgendaIntent","AMAZON.HelpIntent","AMAZON.StopIntent","AMAZON.CancelIntent","AMAZON.FallbackIntent"]);
  console.info("[laje-alexa] accepted",request.type,knownIntents.has(name)?name:"none");
  if(name==="AMAZON.CancelIntent"||name==="AMAZON.StopIntent")return end("Até logo.");
  if(name==="VincularIntent"){
   const code=String(slots?.codigo?.value??"").replace(/\s/g,"");
   if(!/^\d{8}$/.test(code))return end("Diga vincular código, seguido do número de oito dígitos mostrado no painel.",200,true);
   stage="pairing_rpc";const result=await machine(skill,identity,"pair",code);
   return end(result.state==="linked"?"Dispositivo vinculado à Central da Laje. Agora diga estoque baixo, locações vencendo ou agenda de hoje.":result.state==="not_configured"?"A Skill ainda não foi configurada no painel.":result.state==="expired"?"O código expirou ou atingiu o limite de tentativas. Gere outro no painel.":"Código incorreto. Confira no painel.",200,true);
  }
  const help=request.type==="LaunchRequest"||name==="AMAZON.HelpIntent"||name==="AMAZON.FallbackIntent";
  stage="status_rpc";const result=await machine(skill,identity,request.type==="LaunchRequest"?"launch":help?"status":"data");
  if(result.state==="approval_required"&&/^\d{6}$/.test(result.challenge)){
   const spoken=String(result.challenge).split("").join(", ");
   return end("Confirme no painel da Laje o número que vou falar: "+spoken+". Repito: "+spoken+". Depois de confirmar, abra esta Skill novamente.");
  }
  if(result.state==="not_configured")return end("A Skill ainda não foi configurada na Central da Laje.");
  if(result.state!=="linked")return end("Este dispositivo ainda não está vinculado. Abra Assistente Alexa no painel da Laje, clique em vincular pelo painel e depois abra esta Skill novamente.",200,true);
  if(name==="AMAZON.FallbackIntent")return end("Não entendi esse pedido. Tente dizer estoque baixo, consultar estoque de cimento, locações vencendo ou agenda de hoje.",200,true);
  if(help)return end("Bem-vindo à Central da Laje. Diga consultar estoque de cimento, estoque baixo, locações vencendo, empréstimos vencendo ou agenda de hoje.",200,true);
  if(!result.data)return end("Não foi possível consultar a Central da Laje agora.");
  stage="voice_response";return end(answer(name,slots,result.data)+" O que mais deseja consultar?",200,true);
 }catch(e){
  // Classify errors without writing user/device IDs, header values, request contents or credentials.
  const msg=String((e as {message?:unknown})?.message??"").toLowerCase();
  const category=/^(certificate_[a-z_]+|signature_[a-z_]+)$/.test(msg)?msg:/not implemented|not supported|unsupported/.test(msg)?"runtime_unsupported":/rootcertificates|undefined|iterable|certificates.*array/.test(msg)?"runtime_certificate_store":/certificate.*trust|issuer|certificate chain|unable to verify/.test(msg)?"certificate_trust":/signature|digest|hash/.test(msg)?"signature_validation":/timestamp/.test(msg)?"timestamp_validation":/timeout|timed out|network|fetch|connection/.test(msg)?"network":/database/.test(msg)?"database":"other";
  return reject(400,stage+":"+category);
 }
});
