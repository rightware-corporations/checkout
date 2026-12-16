"use client";
import {useState,useEffect,useRef} from "react";
import {validPixelId} from "@/backend/commercial/meta.mjs";
// Experimental isolated frame: third-party script must never see the buyer form.
// The sandbox has an opaque origin and no access to the parent DOM or storage.
// Real Meta attribution and iframe compatibility require an external test.
function documentFor(pixel,mock) {
  if (!validPixelId(pixel)) return "";
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net; img-src https://www.facebook.com https://*.facebook.com data:; connect-src https://www.facebook.com https://*.facebook.com; base-uri 'none'; form-action 'none'">
</head><body><script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];if(!${mock})s.parentNode.insertBefore(t,s)}(window,document,'script','${mock ? "about:blank" : "https://connect.facebook.net/en_US/fbevents.js"}');
if(${mock}){try{parent.document.body;window.__isolated=false}catch(e){window.__isolated=true}}\nfbq('set','autoConfig',false,'${pixel}');
fbq('init','${pixel}');
fbq('trackSingle','${pixel}','PageView');
fbq('trackSingle','${pixel}','ViewContent');
let started=false;addEventListener('message',e=>{if(e.source===parent&&e.data==='orderx:initiate-checkout'&&!started){started=true;fbq('trackSingle','${pixel}','InitiateCheckout')}});
</script></body></html>`;
}
export default function MetaConsent({pixel,mock=false,onConsent,started=false}) {
  const [consent,setConsent]=useState(false);
  const frame=useRef(null);
  const sendStart=()=>{if(consent&&started)frame.current?.contentWindow?.postMessage("orderx:initiate-checkout","*")};
  useEffect(sendStart,[consent,started]);
  if (!validPixelId(pixel)) return null;
  return <section className="dc-card" aria-label="Privacidade publicitária">
    <h2>Privacidade publicitária</h2>
    <p>Com autorização, este checkout pode medir visitas, início do checkout, encomendas e vendas conciliadas. Podes encomendar sem aceitar. A instalação de teste não envia conversões reais.</p>
    <button type="button" className="secondary" onClick={()=>{setConsent(!consent);onConsent?.(!consent)}}>{consent?"Retirar autorização":"Autorizar medição publicitária"}</button>
    {consent && <iframe ref={frame} onLoad={sendStart} title="Medição publicitária Meta" sandbox="allow-scripts" referrerPolicy="no-referrer" hidden srcDoc={documentFor(pixel,mock)}/>}
  </section>;
}
