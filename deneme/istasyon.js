/* KümesTakip · Tartım istasyonu (deneme sürümü)
   QR okut → hayvanı koy → ağırlık sabitlenince fotoğraf çek ve kaydet → hayvanı çıkar → sıradaki.
   KümesTakip'in kendi kayıt katmanını (Store) kullanır; index.html içindeki betikten SONRA yüklenir. */
"use strict";
(()=>{
/* ---- ayarlar ---- */
const AYAR=Object.assign({minG:20,pencereSn:2.5,tolG:5,tolYuzde:0.5,hareketliSn:10,hareketliYuzde:2,birim:"kg",bosG:15,baud:9600,ust:"",yan:"",qr:""},ls("pt_ist")||{});
/* BLE seri çeviricilerde sık görülen servisler (Nordic UART, FFE0, FFF0, TI, Microchip) */
const SERVIS=["6e400001-b5a3-f393-e0a9-e50e24dcca9e",0xffe0,0xfff0,0xffb0,"0000fee7-0000-1000-8000-00805f9b34fb","49535343-fe7d-4ae5-8fa9-9fafd205e455"];

/* ---- saf işlevler (sınanabilir) ---- */
function satirOku(s,birim){
  const t=String(s).replace(/[^\x20-\x7e]/g," ");
  if(/\bOL\b|over|err/i.test(t))return null;
  const m=t.match(/([+-])?\s*(\d+(?:[.,]\d+)?)\s*(kg|g)?(?![a-z])/i);
  if(!m)return null;
  const v=parseFloat(m[2].replace(",","."));if(!isFinite(v))return null;
  const b=(m[3]||birim||"kg").toLowerCase();
  return (m[1]==="-"?-1:1)*v*(b==="kg"?1000:1);
}
const ortanca=a=>{const b=[...a].sort((x,y)=>x-y),h=b.length>>1;return b.length?(b.length%2?b[h]:(b[h-1]+b[h])/2):null};
/* okumalar: [{t(ms),g}] · sonuç: {durum:"bos"|"olcuyor"|"sabit"|"hareketli", g, sapma} */
function degerlendir(ok,now,a){
  const taze=ok.filter(o=>now-o.t<=a.pencereSn*1000);
  if(!taze.length||now-ok[ok.length-1].t>1500)return {durum:"veri yok"};
  const son=taze[taze.length-1].g;
  if(son<a.minG)return {durum:"bos",g:son};
  const kapsam=taze[taze.length-1].t-taze[0].t,gs=taze.map(o=>o.g),fark=Math.max(...gs)-Math.min(...gs),med=ortanca(gs);
  if(taze.length>=4&&kapsam>=a.pencereSn*700&&fark<=Math.max(a.tolG,med*a.tolYuzde/100))return {durum:"sabit",g:Math.round(med),sapma:fark};
  /* hayvan durmuyorsa: kesintisiz dolu geçen uzun pencerenin ortancası */
  let i=ok.length-1;while(i>0&&ok[i-1].g>=a.minG)i--;
  const dolu=ok.slice(i),uz=dolu.filter(o=>now-o.t<=5000),ug=uz.map(o=>o.g),um=ortanca(ug);
  if(now-dolu[0].t>=a.hareketliSn*1000&&uz.length>=8){
    const cv=Math.sqrt(ug.reduce((s,x)=>s+(x-um)**2,0)/ug.length)/um*100;
    if(cv<=a.hareketliYuzde)return {durum:"hareketli",g:Math.round(um),sapma:Math.max(...ug)-Math.min(...ug)};
    return {durum:"olcuyor",g:son,uyari:"Hayvan çok hareketli; üstünü ört veya elle gir"};
  }
  return {durum:"olcuyor",g:son};
}
window.IstasyonSaf={satirOku,degerlendir,ortanca};

/* ---- durum ---- */
let S=null;
const CSS=`#ist{position:fixed;inset:0;z-index:60;background:#0e1512;color:#fff;display:flex;flex-direction:column;font-family:inherit}
#ist video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#ist #vYan{inset:auto 12px auto auto;top:130px;width:30%;height:auto;aspect-ratio:16/9;border:2px solid #fff;border-radius:8px;z-index:1;background:#222}
#ist #vQr{inset:auto auto auto 12px;top:130px;width:24%;height:auto;aspect-ratio:16/9;border:2px solid #8fd0b6;border-radius:8px;z-index:1;background:#222;transform:scaleX(-1)}
#ist .ust,#ist .alt{position:relative;z-index:2;background:rgba(10,18,15,.82);padding:10px 14px}
#ist .ust{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#ist .orta{flex:1}
#ist button,#ist select{min-height:48px;padding:8px 14px;border-radius:10px;border:1px solid #6d857b;background:#1c2a24;color:#fff;font:inherit;font-weight:600}
#ist button.ana{background:#8fd0b6;color:#0b1511;border-color:#8fd0b6}#ist button.tehlike{background:#7d2b22;border-color:#c96a5d}
#ist .kg{font-size:clamp(3rem,15vw,7rem);font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
#ist .kim{font-size:1.5rem;font-weight:700}#ist .ne{font-size:1.15rem;margin:4px 0 8px}#ist .sat{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
#ist .alt.sabit{background:rgba(18,84,60,.94)}#ist .alt.uyari{background:rgba(120,72,8,.95)}#ist .kucuk{font-size:.95rem;opacity:.9}`;
const el=s=>document.querySelector("#ist "+s);
const bekle=ms=>new Promise(r=>setTimeout(r,ms));

function dugmeKoy(){
  if(document.querySelector("#istAc")||!ST.canWrite)return;
  const b=document.createElement("button");b.id="istAc";b.className="btn primary";b.textContent="Tartım istasyonu";
  b.style.cssText="position:fixed;right:14px;bottom:84px;z-index:40;min-height:48px;box-shadow:0 4px 14px rgba(0,0,0,.3)";
  b.onclick=ac;document.body.appendChild(b);
}
setInterval(()=>{dugmeKoy();const b=document.querySelector("#istAc");if(b)b.hidden=!ST.canWrite},1000);

async function ac(){
  if(S)return;
  if(!ST.canWrite){toast("Önce kullanıcı olarak giriş yap");return}
  const st=document.createElement("style");st.id="istCss";st.textContent=CSS;document.head.appendChild(st);
  const d=document.createElement("div");d.id="ist";
  d.innerHTML=`<video id="vUst" playsinline muted autoplay></video><video id="vYan" playsinline muted autoplay></video><video id="vQr" playsinline muted autoplay></video>
   <div class="ust"><button id="iKapat">Kapat</button><button id="iUsb">Teraziye bağlan (USB)</button><button id="iBag">Bluetooth</button>
     <select id="iBaud" aria-label="Terazi hızı">${[1200,2400,4800,9600,19200,38400,115200].map(x=>`<option ${x===AYAR.baud?"selected":""}>${x}</option>`).join("")}</select>
     <label class="kucuk">Üst kamera <select id="kUst"></select></label><label class="kucuk">İç kamera <select id="kYan"></select></label><label class="kucuk">QR kamerası <select id="kQr"></select></label>
     <select id="iGun" aria-label="Ölçüm günü">${days().map(x=>`<option value="${x}">${x}. gün</option>`).join("")}</select>
     <label class="kucuk"><input type="checkbox" id="iAl" checked> Alıştırma (kaydetmez)</label>
     <select id="iBirim" aria-label="Birim yazmayan terazi"><option value="kg">Birim yoksa kg</option><option value="g">Birim yoksa g</option></select>
     <button id="iSim">Sanal terazi</button><span class="kucuk" id="iSay"></span></div>
   <div class="orta"></div>
   <div class="alt" aria-live="polite"><div class="kim" id="iKim"></div><div class="kg" id="iKg">—</div><div class="ne" id="iNe"></div><div class="kucuk" id="iHam"></div><div class="sat" id="iBtn"></div></div>`;
  document.body.appendChild(d);
  S={adim:"qr",ok:[],dara:0,sayac:0,bird:null,tampon:"",kapali:false,ham:""};
  el("#iGun").value=String(nearestDay());el("#iBirim").value=AYAR.birim;
  el("#iBirim").onchange=e=>{AYAR.birim=e.target.value;ls("pt_ist",AYAR);S.ok=[]};
  el("#iGun").onchange=()=>qrAdimi();el("#iKapat").onclick=kapat;el("#iBag").onclick=baglan;el("#iUsb").onclick=usb;el("#iUsb").hidden=!("serial" in navigator);el("#iBaud").hidden=!("serial" in navigator);el("#iBag").hidden=!navigator.bluetooth;
  el("#iBaud").onchange=e=>{AYAR.baud=Number(e.target.value);ls("pt_ist",AYAR)};
  for(const [y,h] of [["ust","#kUst"],["yan","#kYan"],["qr","#kQr"]])el(h).onchange=e=>{AYAR[y]=e.target.value;ls("pt_ist",AYAR);kameralar()};el("#iSim").onclick=sanal;
  el("#iAl").onchange=()=>qrAdimi();
  try{S.kilit=await navigator.wakeLock?.request("screen")}catch(e){}
  await kameralar();if(!S)return;
  qrAdimi();S.saat=setInterval(dongu,200);qrDongu();
}
function kapat(){
  if(!S)return;S.kapali=true;clearInterval(S.saat);clearInterval(S.simSaat);
  for(const k of ["ust","yan","qr"])durdur(k);try{S.usbKes?.()}catch(e){}try{S.cihaz?.gatt.disconnect()}catch(e){}try{S.kilit?.release()}catch(e){}
  S=null;document.querySelector("#ist")?.remove();document.querySelector("#istCss")?.remove();render();
}

/* ---- kameralar: ust = tepeden, yan = kasanın içinden ---- */
const vid=k=>el({ust:"#vUst",yan:"#vYan",qr:"#vQr"}[k]),AD={ust:"Üst",yan:"İç",qr:"QR"};
function durdur(k){try{S.kam?.[k]?.getTracks().forEach(t=>t.stop())}catch(e){}if(S?.kam)S.kam[k]=null}
async function kameralar(){
  S.kam=S.kam||{};
  try{const g=await navigator.mediaDevices.getUserMedia({video:true,audio:false});g.getTracks().forEach(t=>t.stop())}
  catch(e){toast("Kamera açılamadı; tarayıcıda kameraya izin ver.",6000);return}
  const l=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="videoinput");if(!S)return;
  if(!l.some(x=>x.deviceId===AYAR.ust))AYAR.ust=(l.find(x=>x.deviceId!==AYAR.yan)||l[0])?.deviceId||"";
  if(AYAR.yan!=="yok"&&(!l.some(x=>x.deviceId===AYAR.yan)||AYAR.yan===AYAR.ust))AYAR.yan=l.find(x=>x.deviceId!==AYAR.ust)?.deviceId||"";
  /* dizüstünün kendi kamerası varsa QR için o; yoksa üst kamera okur */
  if(AYAR.qr!=="yok"&&!l.some(x=>x.deviceId===AYAR.qr))AYAR.qr=l.find(x=>x.deviceId!==AYAR.ust&&x.deviceId!==AYAR.yan)?.deviceId||"yok";
  if(AYAR.qr===AYAR.ust||AYAR.qr===AYAR.yan)AYAR.qr="yok";
  const sec=(id,v,bos)=>{const s=el(id);s.textContent="";if(bos)s.add(new Option(bos,"yok"));l.forEach((x,i)=>s.add(new Option(x.label||"Kamera "+(i+1),x.deviceId)));s.value=v||"yok"};
  sec("#kUst",AYAR.ust);sec("#kYan",AYAR.yan,"Kapalı");sec("#kQr",AYAR.qr,"Üst kamera");
  for(const k of ["ust","yan","qr"]){
    durdur(k);vid(k).srcObject=null;vid(k).hidden=!AYAR[k]||AYAR[k]==="yok";if(vid(k).hidden)continue;
    try{const a=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:AYAR[k]},width:{ideal:1920},height:{ideal:1080}},audio:false});
      if(!S){a.getTracks().forEach(t=>t.stop());return}
      S.kam[k]=a;a.getVideoTracks()[0].onended=()=>{if(S)toast(AD[k]+" kamera koptu",6000)};vid(k).srcObject=a;await vid(k).play()}
    catch(e){toast(AD[k]+" kamera açılamadı: "+e.message,6000)}
  }
}

/* ---- terazi ---- */
/* RS-232 → USB kabloyla (Chrome/Edge, Windows veya Mac) */
async function usb(){
  let p;try{p=await navigator.serial.requestPort()}catch(e){return}
  try{S.usbKes?.();await p.open({baudRate:AYAR.baud})}catch(e){toast("Terazi açılamadı: "+e.message,6000);return}
  clearInterval(S.simSaat);S.sim=false;S.bagli=true;S.ok=[];el("#iUsb").textContent="Terazi bağlı (USB)";
  const o=p.readable.getReader(),coz=new TextDecoder("ascii");let kes=false;
  S.usbKes=()=>{kes=true;o.cancel().catch(()=>{})};
  try{for(;;){const {value,done}=await o.read();if(done)break;veri(coz.decode(value,{stream:true}))}}catch(e){}
  try{o.releaseLock();await p.close()}catch(e){}
  if(S&&!kes){S.bagli=false;S.ok=[];el("#iUsb").textContent="Terazi koptu, yeniden bağlan";toast("Terazi bağlantısı koptu",6000)}
}
function veri(metin){
  if(!S)return;S.tampon+=metin;
  const p=S.tampon.split(/[\r\n\x03]+/);S.tampon=p.pop().slice(-64);
  for(const x of p){if(!x.trim())continue;S.ham=x.trim().slice(0,40);const g=satirOku(x,AYAR.birim);if(g!=null)oku(g)}
}
function oku(g){S.brut=g;S.ok.push({t:Date.now(),g:g-S.dara});if(S.ok.length>600)S.ok.splice(0,200)}
async function baglan(){
  if(!navigator.bluetooth){toast("Bu tarayıcı Bluetooth terazi desteklemiyor. Chrome kullan.",6000);return}
  try{
    const c=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:SERVIS});
    S.cihaz=c;clearInterval(S.simSaat);S.sim=false;
    c.addEventListener("gattserverdisconnected",()=>{if(S&&!S.kapali){S.bagli=false;S.ok=[];tekrar(c)}});
    await gatt(c);
  }catch(e){if(e.name!=="NotFoundError")toast("Bağlanamadı: "+e.message,6000)}
}
async function gatt(c){
  const srv=await c.gatt.connect(),coz=new TextDecoder("ascii");let n=0;
  for(const s of await srv.getPrimaryServices())for(const k of await s.getCharacteristics())
    if(k.properties.notify||k.properties.indicate){try{await k.startNotifications();k.addEventListener("characteristicvaluechanged",e=>veri(coz.decode(e.target.value)));n++}catch(e){}}
  if(!n)throw new Error("Bu cihaz veri göndermiyor; doğru cihazı seçtiğinden emin ol");
  if(!S)return;S.bagli=true;el("#iBag").textContent="Terazi: "+(c.name||"bağlı");
}
async function tekrar(c){
  el("#iBag").textContent="Terazi koptu, deneniyor…";
  while(S&&!S.kapali&&!S.bagli&&S.cihaz===c){await bekle(2000);try{await gatt(c)}catch(e){}}
}
/* Terazi olmadan denemek için: hayvan yok → konur → sabitlenir. Yalnız alıştırmada çalışır. */
function sanal(){
  if(!el("#iAl").checked){toast("Sanal terazi yalnızca alıştırmada çalışır");return}
  clearInterval(S.simSaat);S.sim=true;S.simG=0;S.dara=0;S.ok=[];S.ham="Sanal terazi";
  S.simSaat=setInterval(()=>{if(S)oku(S.simG?S.simG+(Math.random()-.5)*(Date.now()-S.simT<2500?120:3):0)},120);toast("Sanal terazi çalışıyor");ciz();
}

/* ---- akış ---- */
const gun=()=>Number(el("#iGun").value);
function qrAdimi(){S.adim="qr";S.bird=null;S.sonuc=null;ciz()}
async function qrDongu(){
  let det=null;try{if("BarcodeDetector" in window&&(await BarcodeDetector.getSupportedFormats()).includes("qr_code"))det=new BarcodeDetector({formats:["qr_code"]})}catch(e){}
  if(!det)try{await loadScript(LIB.jsqr)}catch(e){}
  const c=document.createElement("canvas"),x=c.getContext("2d",{willReadFrequently:true});
  while(S&&!S.kapali){
    const v=S.kam?.qr?vid("qr"):vid("ust");
    if(S.adim==="qr"&&v&&v.readyState>=2&&v.videoWidth){
      let t=null;
      try{if(det)t=(await det.detect(v))[0]?.rawValue;
        else if(window.jsQR){c.width=960;c.height=Math.round(v.videoHeight*960/v.videoWidth);x.drawImage(v,0,0,c.width,c.height);t=window.jsQR(x.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data}}catch(e){}
      if(t&&S&&S.adim==="qr"){const id=parseQR(t);if(!penOfId(id))sec(id)}
    }
    await bekle(det?120:220);
  }
}
function sec(id){
  const b=ST.birds[id];
  if(!b){if(S.yok!==id){S.yok=id;toast(id+" bu denemede yok")}return}
  if(b.status&&b.status!=="aktif"){dur(`${id} kayıtta "${b.status}" görünüyor. Etiketi kontrol et.`,[["Yine de tart",()=>ata(b)],["Başka hayvan",qrAdimi]]);return}
  const e=wOf(b,gun());
  if(e!=null&&!el("#iAl").checked){dur(`${id} için ${gun()}. gün ağırlığı zaten var: ${fmt(e)} g`,[["Yeniden tart",()=>ata(b)],["Başka hayvan",qrAdimi]]);return}
  ata(b);
}
function ata(b){S.bird=b;S.yok=null;try{navigator.vibrate?.(60)}catch(e){}
  const s=S.ok[S.ok.length-1];S.adim=s&&Date.now()-s.t<1500&&s.g>=AYAR.minG?"bosalt0":"tart";ciz()}
function dur(m,dg){S.adim="soru";S.soru=m;S.dg=dg;ciz()}
function dongu(){
  if(!S)return;const r=degerlendir(S.ok.length?S.ok:[{t:0,g:0}],Date.now(),AYAR);S.r=r;
  if(S.adim==="bosalt0"&&r.durum==="bos"){S.adim="tart";ciz()}
  else if(S.adim==="tart"&&(r.durum==="sabit"||r.durum==="hareketli"))olctu(r);
  else if(S.adim==="cikar"&&r.durum==="bos"&&r.g<AYAR.bosG)qrAdimi();
  if(el("#iKg")){
    const g=S.sonuc&&S.adim!=="qr"?S.sonuc.g:r.g;el("#iKg").textContent=g==null?"—":fmt(g)+" g";
    el("#iHam").textContent=r.durum==="veri yok"?"Teraziden veri gelmiyor":(r.uyari||("Teraziden gelen: "+S.ham));
  }
}
function olctu(r){
  S.sonuc=r;const b=S.bird,e=expectedW(b,gun());
  if(e&&Math.abs(r.g-e)/e>0.25)dur(`${fmt(r.g)} g, beklenen yaklaşık ${fmt(e)} g. Doğru hayvan mı?`,[["Doğru, kaydet",()=>kaydet()],["Yeniden tart",()=>{S.sonuc=null;S.ok=[];S.adim="tart";ciz()}],["Vazgeç",cikar]]);
  else kaydet();
}
function cikar(){S.sonuc=null;S.adim="cikar";ciz()}
async function foto(k){
  const v=vid(k);if(S.kam?.[k]?.getVideoTracks()[0]?.readyState!=="live"||!v.videoWidth)return null;
  const c=document.createElement("canvas"),o=Math.min(1,1600/Math.max(v.videoWidth,v.videoHeight));c.width=Math.round(v.videoWidth*o);c.height=Math.round(v.videoHeight*o);
  c.getContext("2d").drawImage(v,0,0,c.width,c.height);return new Promise(r=>c.toBlob(r,"image/jpeg",.88));
}
async function kaydet(eksikTamam){
  if(S.adim==="kayit")return;S.adim="kayit";ciz();
  const b=S.bird,d=gun(),r=S.sonuc,al=el("#iAl").checked;
  try{
    const [ust,yan]=await Promise.all([foto("ust"),foto("yan")]);if(!S)return;
    const eksik=[!ust&&"üst",!yan&&AYAR.yan!=="yok"&&"iç"].filter(Boolean);
    if(eksik.length&&eksikTamam!==true){dur(`${fmt(r.g)} g ölçüldü ama ${eksik.join(" ve ")} fotoğraf çekilemedi.`,[["Yeniden çek",()=>kaydet()],["Fotoğraf eksik kaydet",()=>kaydet(true)],["Vazgeç",cikar]]);return}
    if(!al){
      if(S.sim)throw new Error("Sanal terazi ağırlığı kaydedilmez");
      const p={w:String(r.g),date:dateOfDay(d)||todayISO(),at:new Date().toISOString(),wKaynak:r.durum==="elle"?"elle":"istasyon",wDurum:r.durum,wAralik:r.sapma==null?"":String(Math.round(r.sapma))};
      for(const [y,x] of [["top",ust],["side",yan]])if(x){const ref=await Store.putPhoto(x,b.id);if(ref)p[y]=ref}
      if(!await Store.patch("birds/"+b.id,{weeks:{["d"+d]:p}}))throw new Error("Kayıt yapılamadı");
    }
    if(!S)return;S.sayac++;S.son=`${b.id} · ${fmt(r.g)} g · ${[ust,yan].filter(Boolean).length} fotoğraf${al?" · alıştırma, kaydedilmedi":" · kaydedildi"}`;
    S.adim="cikar";ciz();
  }catch(e){if(S)dur("Kaydedilemedi: "+e.message,[["Tekrar dene",()=>kaydet()],["Vazgeç",cikar]])}
}
function elle(){
  const n=S.adim==="qr"?prompt("Hayvan numarası (ör. AT017)"):prompt("Ağırlık, gram");if(!n||!S)return;
  if(S.adim==="qr"){S.yok=null;sec(normId(n))}
  else{const g=num(n);if(!(g>0&&g<10000)){toast("Geçerli bir gram değeri yaz");return}olctu({durum:"elle",g:Math.round(g)})}
}
function ciz(){
  if(!S||!el("#iNe"))return;const b=S.bird,a=el(".alt");
  a.className="alt"+(S.adim==="cikar"&&S.sonuc?" sabit":S.adim==="soru"?" uyari":"");
  el("#iKim").textContent=b?`${b.id} · ${gname(b.geno)} · Kümes ${b.pen??"?"}`:"Sıradaki hayvan";
  el("#iNe").textContent={qr:"QR etiketini kameraya göster",bosalt0:"Terazi dolu. Kutuyu boşalt veya Dara al'a bas",tart:"Hayvanı kutuya koy, elini çek",kayit:"Fotoğraf çekiliyor, kaydediliyor…",soru:S.soru,cikar:S.sonuc?S.son+". Hayvanı çıkar":"Kaydedilmedi. Hayvanı çıkar"}[S.adim];
  el("#iSay").textContent=S.sayac+" hayvan"+(ST.pending.length?` · ${ST.pending.length} kayıt bekliyor`:"");
  const bt=S.adim==="soru"?S.dg.map((x,i)=>[x[0],x[1],i===0]):[
    ...(S.adim==="qr"?[["Numarayı elle gir",elle]]:[]),...(S.adim==="tart"?[["Ağırlığı elle gir",elle],["Başka hayvan",qrAdimi]]:[]),
    ...(["qr","bosalt0"].includes(S.adim)?[["Dara al (kutu boşken)",()=>{if(S.brut==null)return toast("Teraziden veri yok");S.dara=S.brut;S.ok=[];toast("Dara alındı")}]]:[]),
    ...(S.adim==="cikar"?[["Sıradaki",qrAdimi,true]]:[]),
    ...(S.sim&&S.adim==="tart"?[["Sanal hayvanı koy",()=>{S.simT=Date.now();S.simG=Math.round((expectedW(S.bird,gun())||1000)*(.93+Math.random()*.14))},true]]:[]),
    ...(S.sim&&S.adim==="cikar"?[["Sanal hayvanı çıkar",()=>{S.simG=0},true]]:[])];
  const k=el("#iBtn");k.textContent="";for(const [ad,f,ana] of bt){const x=document.createElement("button");x.textContent=ad;if(ana)x.className="ana";x.onclick=f;k.appendChild(x)}
}
window.IstasyonTest={veri,durum:()=>S};
})();
