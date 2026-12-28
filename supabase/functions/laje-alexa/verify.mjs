// Alexa HTTPS request verification: strictly allowed Amazon URL, trusted X.509
// chain, validity, exact DNS SAN, and RSA PKCS#1 SHA-256 of original bytes.
// Node-forge provides certificate parsing/chain and RSA verification.
import forge from "npm:node-forge@1.4.1";
import roots from "./trusted-roots.mjs";
const {pki,md,util}=forge;
let trusted;
const cache=new Map();
const fail=(tag)=>{throw new Error(tag)};
function trustStore(){
 if(!trusted){
  trusted=pki.createCaStore([]);
  for(const pem of roots)trusted.addCertificate(pem);
 }
 return trusted;
}
export async function verifyAmazon(raw,certUrl,signature){
 const u=new URL(certUrl);
 if(u.protocol!=="https:"||u.hostname!=="s3.amazonaws.com"||(u.port&&u.port!=="443")||u.username||u.password||!/^\/echo\.api\/[a-zA-Z0-9._/-]+$/.test(u.pathname)||u.search||u.hash)fail("certificate_url");
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(signature)||signature.length>2048)fail("signature_format");
 let cached=cache.get(u.href), leaf;
 if(cached&&cached.until>Date.now())leaf=cached.leaf;
 else{
  const r=await fetch(u.href,{redirect:"error",signal:AbortSignal.timeout(3500)});
  if(!r.ok)fail("certificate_download");
  const txt=await r.text();if(txt.length>65536)fail("certificate_size");
  const pems=txt.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)||[];
  if(!pems.length||pems.length>10)fail("certificate_parse");
  const chain=pems.map(pem=>pki.certificateFromPem(pem));leaf=chain[0];
  const now=Date.now();
  for(const cert of chain)if(cert.validity.notBefore.getTime()>now||cert.validity.notAfter.getTime()<now)fail("certificate_validity");
  if(!leaf.getExtension("subjectAltName")?.altNames?.some(x=>x.type===2&&x.value==="echo-api.amazon.com"))fail("certificate_san");
  const keyUsage=leaf.getExtension("keyUsage");if(keyUsage&&!keyUsage.digitalSignature)fail("certificate_key_usage");
  if(leaf.getExtension("basicConstraints")?.cA)fail("certificate_leaf_ca");
  if(pki.verifyCertificateChain(trustStore(),chain)!==true)fail("certificate_trust");
  const until=Math.min(now+300000,...chain.map(c=>c.validity.notAfter.getTime()));
  if(cache.size>=8)cache.clear();
  cache.set(u.href,{leaf,until});
 }
 const digest=md.sha256.create();digest.update(raw,"utf8");
 if(!leaf.publicKey.verify(digest.digest().bytes(),util.decode64(signature)))fail("signature_invalid");
}
