import { SkillRequestSignatureVerifier, TimestampVerifier } from "npm:ask-sdk-express-adapter@2.14.0";
import { answer } from "./voice.mjs";

const end=(text:string,status=200,keep=false)=>new Response(JSON.stringify({
 version:"1.0",
 response:{outputSpeech:{type:"PlainText",text:text.slice(0,2500)},shouldEndSession:!keep,...(keep?{reprompt:{outputSpeech:{type:"PlainText",text:"O que você deseja consultar?"}}}:{})}
}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const reject=(status=400)=>new Response("Invalid request",{status,headers:{"Cache-Control":"no-store"}});
const verifier=new SkillRequestSignatureVerifier();
const timer=new TimestampVerifier();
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
 if(req.method!=="POST")return reject(405);
 const cert=req.headers.get("signaturecertchainurl"),sig=req.headers.get("signature-256");
 if(!cert||!sig||sig.length>2048||cert.length>512)return reject();
 try{
  // Explicit canonical allowlist before SDK downloads any URL.
  const u=new URL(cert);if(u.protocol!=="https:"||u.hostname!=="s3.amazonaws.com"||(u.port&&u.port!=="443")||u.username||u.password||!/^\/echo\.api\/[a-zA-Z0-9._/-]+$/.test(u.pathname)||u.search||u.hash)return reject();
  const raw=await req.text();if(raw.length>100000)return reject(413);
  // Amazon SDK verifies trust chain, SAN, validity and RSA-SHA256 over the original body.
  await timer.verify(raw);
  await verifier.verify(raw,{"signaturecertchainurl":cert,"signature-256":sig});
  const env=JSON.parse(raw),request=env.request,system=env.context?.System;
  const skill=system?.application?.applicationId, user=system?.user?.userId, device=system?.device?.deviceId;
  if(typeof skill!=="string"||!/^amzn1\.ask\.skill\.[0-9a-f-]{36}$/i.test(skill)||typeof user!=="string"||!user||typeof device!=="string"||!device||user.length>1024||device.length>1024)return reject();
  if(env.session?.application?.applicationId&&env.session.application.applicationId!==skill)return reject();
  if(Math.abs(Date.now()-Date.parse(request?.timestamp))>150000||!Number.isFinite(Date.parse(request?.timestamp)))return reject();
  const identity=hex(await crypto.subtle.digest("SHA-256",bytes.encode(JSON.stringify([skill,user,device]))));
  if(request.type==="SessionEndedRequest")return new Response(JSON.stringify({version:"1.0",response:{}}),{headers:{"Content-Type":"application/json"}});
  if(!["LaunchRequest","IntentRequest"].includes(request.type))return reject();
  const name=request.intent?.name,slots=request.intent?.slots;
  if(name==="AMAZON.CancelIntent"||name==="AMAZON.StopIntent")return end("Até logo.");
  if(name==="VincularIntent"){
   const code=String(slots?.codigo?.value??"").replace(/\s/g,"");
   if(!/^\d{8}$/.test(code))return end("Diga vincular código, seguido do número de oito dígitos mostrado no painel.",200,true);
   const result=await machine(skill,identity,"pair",code);
   return end(result.state==="linked"?"Dispositivo vinculado à Central da Laje. Agora você pode consultar estoque, locações e agenda.":result.state==="not_configured"?"A Skill ainda não foi configurada no painel.":result.state==="expired"?"O código expirou ou atingiu o limite de tentativas. Gere outro no painel.":"Código incorreto. Confira no painel.");
  }
  const help=request.type==="LaunchRequest"||name==="AMAZON.HelpIntent"||name==="AMAZON.FallbackIntent";
  const result=await machine(skill,identity,help?"status":"data");
  if(result.state==="not_configured")return end("A Skill ainda não foi configurada na Central da Laje.");
  if(result.state!=="linked")return end("Este dispositivo ainda não está vinculado. Abra Assistente Alexa no painel da Laje, gere um código e diga vincular código seguido do número.",200,true);
  if(help)return end("Bem-vindo à Central da Laje. Diga consultar estoque de cimento, estoque baixo, locações vencendo, empréstimos vencendo ou agenda de hoje.",200,true);
  if(!result.data)return end("Não foi possível consultar a Central da Laje agora.");
  return end(answer(name,slots,result.data));
 }catch(_e){
  // Do not log signed request contents, credentials or pairing codes.
  return reject();
 }
});
