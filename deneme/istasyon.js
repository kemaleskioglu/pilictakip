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
const CSS=`#ist{position:fixed;inset:0;z-index:60;background:#f1f1ec;color:#17211c;display:flex;flex-direction:column;font-family:inherit;overflow:auto;-webkit-text-size-adjust:100%}
#ist *{box-sizing:border-box}#ist [hidden]{display:none!important}
#ist .serit{padding:8px 16px;font-weight:700;background:#ffe9a8;color:#4a3600;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
#ist .serit.gercek{background:#a3271b;color:#fff}
#ist .ust{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 16px;background:#fff;border-bottom:1px solid #d9dcd5}
#ist .ust h2{margin:0 auto 0 0;font-size:1.25rem}
#ist button,#ist select,#ist input{min-height:48px;padding:8px 14px;border-radius:10px;border:1px solid #87948c;background:#fff;color:#17211c;font:inherit;font-weight:600;max-width:100%}
#ist button{cursor:pointer}#ist button:focus-visible,#ist select:focus-visible,#ist input:focus-visible{outline:3px solid #e0a100;outline-offset:2px}
#ist button.ana{background:#1f5c4a;color:#fff;border-color:#1f5c4a}#ist .serit button{min-height:44px}
#ist .govde{flex:1;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(320px,1fr);gap:16px;padding:16px;align-items:start}
#ist .kam{position:relative;background:#22302a;border-radius:14px;overflow:hidden;aspect-ratio:16/9;color:#fff}
#ist .kam video{width:100%;height:100%;object-fit:cover;display:block}#ist #vQr{transform:scaleX(-1)}
#ist .kam .ad{position:absolute;left:10px;top:10px;background:rgba(0,0,0,.65);padding:3px 10px;border-radius:7px;font-size:.95rem;font-weight:600}
#ist .kam .msj{position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;text-align:center;padding:44px 16px 16px;background:#22302a;font-size:1.02rem;line-height:1.4}
#ist .iki{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
#ist .pano{background:#fff;border:1px solid #d9dcd5;border-radius:14px;padding:18px}
#ist .pano.sabit{background:#e2f3ea;border-color:#1f5c4a}#ist .pano.uyari{background:#fff1d6;border-color:#a86400}
#ist ol.adim{list-style:none;display:flex;gap:6px;margin:0 0 14px;padding:0}#ist ol.adim li{flex:1;font-size:.92rem;padding-top:7px;border-top:5px solid #cdd3cc;color:#55625b}
#ist ol.adim li.on{border-color:#1f5c4a;color:#17211c;font-weight:700}#ist ol.adim li.tamam{border-color:#8dbba9}
#ist .kim{font-size:1.35rem;font-weight:700}#ist .kg{font-size:clamp(3rem,8vw,5.4rem);font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}
#ist .ne{font-size:1.15rem;margin:6px 0 4px;line-height:1.4}#ist .kucuk{font-size:.98rem;color:#4c5952}#ist .sat{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
#ist form.sat input{flex:1;min-width:120px}
#ist .son{margin:14px 0 0;padding:0;list-style:none}#ist .son li{padding:7px 0;border-top:1px solid #d9dcd5;font-variant-numeric:tabular-nums}
#ist .ayar{background:#fff;border-bottom:1px solid #d9dcd5;padding:14px 16px;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
#ist .ayar label{display:flex;flex-direction:column;gap:4px;font-size:.98rem}
@media(max-width:820px){#ist .govde{grid-template-columns:minmax(0,1fr);padding:10px;gap:10px}#ist .pano{order:-1;padding:14px}#ist .ust h2{width:100%}}`;
const el=s=>document.querySelector("#ist "+s);
const bekle=ms=>new Promise(r=>setTimeout(r,ms));

function dugmeKoy(){
  if(document.querySelector("#istAc")||!ST.canWrite)return;
  const b=document.createElement("button");b.id="istAc";b.className="btn primary";b.textContent="Tartım istasyonu";
  b.style.cssText="position:fixed;right:14px;bottom:84px;z-index:40;min-height:48px;box-shadow:0 4px 14px rgba(0,0,0,.3)";
  b.onclick=ac;document.body.appendChild(b);
}
setInterval(()=>{dugmeKoy();const b=document.querySelector("#istAc");if(b)b.hidden=!ST.canWrite},1000);

const ETIKET={ust:"Üst kamera",yan:"İç kamera",qr:"QR kamerası"};
const kart=k=>`<div class="kam" id="c_${k}"><video id="${{ust:"vUst",yan:"vYan",qr:"vQr"}[k]}" playsinline muted autoplay></video><div class="ad">${ETIKET[k]}</div><div class="msj" id="m_${k}"></div></div>`;
async function ac(){
  if(S)return;
  if(!ST.canWrite){toast("Önce kullanıcı olarak giriş yap");return}
  const st=document.createElement("style");st.id="istCss";st.textContent=CSS;document.head.appendChild(st);
  const d=document.createElement("div");d.id="ist";d.lang="tr";d.setAttribute("role","dialog");d.setAttribute("aria-label","Tartım istasyonu");
  d.innerHTML=`<div class="serit" id="iSerit"><span id="iMod"></span><button id="iModB"></button></div>
   <div class="ust"><h2>Tartım istasyonu</h2>
     <select id="iGun" aria-label="Ölçüm günü">${days().map(x=>`<option value="${x}">${x}. gün</option>`).join("")}</select>
     <button id="iUsb">Teraziyi bağla</button><button id="iAyar" aria-expanded="false" aria-controls="iAyarK">Ayarlar</button><button id="iKapat">Kapat</button></div>
   <div class="ayar" id="iAyarK" hidden>
     <label>Üst kamera <select id="kUst"></select></label><label>İç kamera <select id="kYan"></select></label><label>QR kamerası <select id="kQr"></select></label>
     <label>Terazi hızı (baud) <select id="iBaud">${[1200,2400,4800,9600,19200,38400,115200].map(x=>`<option ${x===AYAR.baud?"selected":""}>${x}</option>`).join("")}</select></label>
     <label>Terazi birim yazmıyorsa <select id="iBirim"><option value="kg">kg say</option><option value="g">g say</option></select></label>
     <label>Bluetooth terazi <button id="iBag" type="button">Bluetooth ile bağla</button></label></div>
   <div class="govde"><div>${kart("ust")}<div class="iki">${kart("yan")}${kart("qr")}</div></div>
   <div class="pano" id="iPano"><ol class="adim">${["Hayvanı tanı","Tart","Kaydet","Çıkar"].map(x=>`<li>${x}</li>`).join("")}</ol>
     <div class="kim" id="iKim"></div><div class="kg" id="iKg">—</div><div class="ne" id="iNe" aria-live="polite"></div><div class="kucuk" id="iHam"></div>
     <form class="sat" id="iForm" hidden><input id="iGir" autocomplete="off"><button class="ana">Tamam</button><button type="button" id="iFv">Vazgeç</button></form>
     <div class="sat" id="iBtn"></div><div class="kucuk" id="iSay" style="margin-top:14px"></div><ul class="son" id="iSon"></ul></div></div>`;
  document.body.appendChild(d);
  S={adim:"qr",al:true,ok:[],dara:0,sayac:0,bird:null,tampon:"",kapali:false,ham:"",kam:{},liste:[]};
  el("#iGun").value=String(nearestDay());el("#iBirim").value=AYAR.birim;
  el("#iBirim").onchange=e=>{AYAR.birim=e.target.value;ls("pt_ist",AYAR);S.ok=[]};
  el("#iGun").onchange=()=>qrAdimi();el("#iKapat").onclick=kapat;el("#iBag").onclick=baglan;el("#iBag").disabled=!navigator.bluetooth;
  el("#iUsb").onclick=()=>"serial" in navigator?usb():toast("Bu tarayıcı USB teraziyi desteklemiyor. Bilgisayarda Chrome veya Edge kullan.",6000);
  el("#iAyar").onclick=()=>{const k=el("#iAyarK");k.hidden=!k.hidden;el("#iAyar").setAttribute("aria-expanded",String(!k.hidden))};
  el("#iBaud").onchange=e=>{AYAR.baud=Number(e.target.value);ls("pt_ist",AYAR);if(S.usbKes)toast("Yeni hız için teraziyi yeniden bağla")};
  for(const [y,h] of [["ust","#kUst"],["yan","#kYan"],["qr","#kQr"]])el(h).onchange=e=>{
    const v=e.target.value;if(v!=="yok")for(const o of ["ust","yan","qr"])if(o!==y&&AYAR[o]===v)AYAR[o]=o==="ust"?AYAR[y]:"yok";
    AYAR[y]=v;ls("pt_ist",AYAR);kameralar()};
  el("#iModB").onclick=modDegis;
  el("#iForm").onsubmit=e=>{e.preventDefault();girildi(el("#iGir").value)};el("#iFv").onclick=()=>{S.gir=null;ciz()};
  /* Önce ekran çizilir; kamera izni sonra beklenir. Böylece ekran hiçbir zaman boş kalmaz. */
  qrAdimi();S.saat=setInterval(dongu,200);S.isik=setInterval(isikBak,1000);
  navigator.wakeLock?.request("screen").then(k=>{if(S)S.kilit=k;else k.release()}).catch(()=>{});
  kameralar();qrDongu();
}
function kapat(){
  if(!S)return;
  if(S.adim==="kayit"){toast("Kayıt sürüyor, birkaç saniye bekle");return}
  S.kapali=true;clearInterval(S.saat);clearInterval(S.simSaat);clearInterval(S.isik);
  for(const k of ["ust","yan","qr"])durdur(k);try{S.usbKes?.()}catch(e){}try{S.cihaz?.gatt.disconnect()}catch(e){}try{S.kilit?.release()}catch(e){}
  S=null;document.querySelector("#ist")?.remove();document.querySelector("#istCss")?.remove();render();
}
function modDegis(){
  if(S.adim==="kayit")return;
  if(!S.al){S.al=true;qrAdimi();return}
  dur("Gerçek kayda geçilsin mi? Bundan sonra ağırlık ve fotoğraflar hayvanın sayfasına yazılır.",[["Gerçek kayda geç",()=>{clearInterval(S.simSaat);if(S.sim){S.sim=false;S.ok=[];S.ham="";S.brut=null}S.al=false;qrAdimi()}],["Alıştırmada kal",qrAdimi]]);
}

/* ---- kameralar: ust = tepeden, yan = kasanın içinden, qr = etiketi okuyan ---- */
const vid=k=>el({ust:"#vUst",yan:"#vYan",qr:"#vQr"}[k]);
function durdur(k){try{S.kam?.[k]?.getTracks().forEach(t=>{t.onended=null;t.stop()})}catch(e){}if(S?.kam)S.kam[k]=null}
function kamMesaj(k,m,dugme){
  const x=el("#m_"+k);if(!x)return;x.hidden=!m;x.textContent="";if(!m)return;
  const p=document.createElement("div");p.textContent=m;x.appendChild(p);
  if(dugme){const b=document.createElement("button");b.type="button";b.textContent="Yeniden dene";b.onclick=kameralar;x.appendChild(b)}
}
const kamHata=e=>({NotAllowedError:"Kamera izni verilmedi. Adres çubuğunun solundaki simgeden Kamera'yı aç. Mac'te Sistem Ayarları > Gizlilik ve Güvenlik > Kamera bölümünde Chrome da açık olmalı.",NotFoundError:"Bağlı kamera bulunamadı. Kameranın USB kablosunu kontrol et.",NotReadableError:"Kamerayı başka bir uygulama kullanıyor. Zoom, FaceTime gibi uygulamaları kapat."}[e?.name]||"Kamera açılamadı: "+(e?.message||e));
/* Bir istek yanıtsız kalırsa (izin penceresi görülmediyse) ekranda söylenir, istek sürer */
async function kameralar(){
  const sira=S.kamSira=(S.kamSira||0)+1,gecerli=()=>S&&S.kamSira===sira;
  for(const k of ["ust","yan","qr"])durdur(k);
  el("#c_ust").hidden=false;el("#c_yan").hidden=el("#c_qr").hidden=true;
  if(!navigator.mediaDevices?.getUserMedia){kamMesaj("ust","Bu tarayıcı kamerayı desteklemiyor. Bilgisayarda Chrome veya Edge kullan.");return}
  kamMesaj("ust","Kamera açılıyor. Tarayıcı izin sorarsa İzin ver'e bas.");
  const uzun=setTimeout(()=>{if(gecerli())kamMesaj("ust","Kamera izni bekleniyor. Sayfanın üstünde çıkan pencerede İzin ver'e bas. Pencere yoksa adres çubuğunun solundaki simgeden Kamera'yı aç.",true)},5000);
  let l;
  try{const g=await navigator.mediaDevices.getUserMedia({video:true,audio:false});g.getTracks().forEach(t=>t.stop());
    l=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="videoinput")}
  catch(e){clearTimeout(uzun);if(gecerli())kamMesaj("ust",kamHata(e),true);return}
  clearTimeout(uzun);if(!gecerli())return;
  /* iPhone ve sanal kameralar kendiliğinden seçilmez; çoğu zaman siyah görüntü verir */
  const var_=v=>l.some(x=>x.deviceId===v),puan=x=>/iphone|ipad|obs|virtual|sanal|snap|desk view|masa/i.test(x.label)?2:/facetime|built-?in|integrated|dahili|internal/i.test(x.label)?1:0;
  const sirali=[...l].sort((a,b)=>puan(a)-puan(b)),uygun=sirali.filter(x=>puan(x)<2);
  if(!var_(AYAR.ust))AYAR.ust=((uygun.find(x=>x.deviceId!==AYAR.yan&&x.deviceId!==AYAR.qr)||sirali[0])||{}).deviceId||"";
  if(AYAR.yan!=="yok"&&(!var_(AYAR.yan)||AYAR.yan===AYAR.ust))AYAR.yan=uygun.find(x=>x.deviceId!==AYAR.ust&&puan(x)===0)?.deviceId||"";
  if(AYAR.qr!=="yok"&&(!var_(AYAR.qr)||[AYAR.ust,AYAR.yan].includes(AYAR.qr)))AYAR.qr=uygun.find(x=>x.deviceId!==AYAR.ust&&x.deviceId!==AYAR.yan)?.deviceId||"";
  const doldur=(id,v,bos)=>{const s=el(id);s.textContent="";if(bos)s.add(new Option(bos,"yok"));l.forEach((x,i)=>s.add(new Option(x.label||"Kamera "+(i+1),x.deviceId)));s.value=v||"yok"};
  doldur("#kUst",AYAR.ust);doldur("#kYan",AYAR.yan,"Kapalı");doldur("#kQr",AYAR.qr,"Üst kamera okusun");
  for(const k of ["ust","yan","qr"]){
    const acik=!!AYAR[k]&&AYAR[k]!=="yok";el("#c_"+k).hidden=!acik;if(!acik)continue;
    kamMesaj(k,"Kamera açılıyor…");
    try{const a=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:AYAR[k]},width:{ideal:1920},height:{ideal:1080}},audio:false});
      if(!gecerli()){a.getTracks().forEach(t=>t.stop());return}
      S.kam[k]=a;a.getVideoTracks()[0].onended=()=>{if(S)kamMesaj(k,"Kamera bağlantısı koptu. Kabloyu kontrol et.",true)};
      vid(k).srcObject=a;vid(k).play().catch(()=>{});kamMesaj(k,"")}
    catch(e){if(gecerli())kamMesaj(k,kamHata(e),true)}
  }
}
/* Kamera açık ama görüntü simsiyahsa nedenini söyle */
function isikBak(){
  if(!S)return;const c=isikBak.c||(isikBak.c=document.createElement("canvas"));c.width=32;c.height=18;const x=c.getContext("2d",{willReadFrequently:true});S.kara=S.kara||{};
  for(const k of ["ust","yan","qr"]){
    const v=vid(k);if(!S.kam[k]||!v.videoWidth)continue;
    try{x.drawImage(v,0,0,32,18);const p=x.getImageData(0,0,32,18).data;let m=0;for(let i=0;i<p.length;i+=4)m=Math.max(m,p[i],p[i+1],p[i+2]);
      const eski=S.kara[k]||0;S.kara[k]=m<14?eski+1:0;
      if(S.kara[k]===3)kamMesaj(k,"Kamera açık ama görüntü siyah. Lens kapağını ve LED'i kontrol et ya da Ayarlar'dan başka bir kamera seç.",true);
      else if(!S.kara[k]&&eski>=3)kamMesaj(k,"")}catch(e){}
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
  if(S&&!kes){S.bagli=false;S.ok=[];el("#iUsb").textContent="Teraziyi yeniden bağla";toast("Terazi bağlantısı koptu",6000)}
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
  if(!S)return;S.bagli=true;el("#iBag").textContent="Bağlı: "+(c.name||"terazi");el("#iUsb").textContent="Terazi bağlı";
}
async function tekrar(c){
  el("#iBag").textContent="Terazi koptu, deneniyor…";
  while(S&&!S.kapali&&!S.bagli&&S.cihaz===c){await bekle(2000);try{await gatt(c)}catch(e){}}
}
/* Terazi olmadan denemek için: hayvan yok → konur → sabitlenir. Yalnız alıştırmada çalışır. */
function sanal(){
  if(!S.al)return;
  clearInterval(S.simSaat);S.sim=true;S.simG=0;S.dara=0;S.ok=[];S.ham="Sanal terazi";
  S.simSaat=setInterval(()=>{if(S)oku(S.simG?S.simG+(Math.random()-.5)*(Date.now()-S.simT<2500?120:3):0)},120);ciz();
}

/* ---- akış ---- */
const gun=()=>Number(el("#iGun").value);
function qrAdimi(){if(S.adim==="kayit")return;S.gir=null;S.adim="qr";S.bird=null;S.sonuc=null;ciz()}
async function qrDongu(){
  let det=null;try{if("BarcodeDetector" in window&&(await BarcodeDetector.getSupportedFormats()).includes("qr_code"))det=new BarcodeDetector({formats:["qr_code"]})}catch(e){}
  if(!det)try{await loadScript(LIB.jsqr)}catch(e){}
  const c=document.createElement("canvas"),x=c.getContext("2d",{willReadFrequently:true});
  while(S&&!S.kapali){
    const v=S.kam?.qr?vid("qr"):vid("ust");
    if(S.adim==="qr"&&!S.gir&&v&&v.readyState>=2&&v.videoWidth){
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
  if(e!=null&&!S.al){dur(`${id} için ${gun()}. gün ağırlığı zaten var: ${fmt(e)} g`,[["Yeniden tart",()=>ata(b)],["Başka hayvan",qrAdimi]]);return}
  ata(b);
}
function ata(b){S.bird=b;S.yok=null;try{navigator.vibrate?.(60)}catch(e){}
  const s=S.ok[S.ok.length-1];S.adim=s&&Date.now()-s.t<1500&&s.g>=AYAR.minG?"bosalt0":"tart";ciz()}
function dur(m,dg){S.gir=null;S.adim="soru";S.soru=m;S.dg=dg;ciz()}
function dongu(){
  if(!S)return;const r=degerlendir(S.ok.length?S.ok:[{t:0,g:0}],Date.now(),AYAR);S.r=r;
  if(S.gir){}
  else if(S.adim==="bosalt0"&&r.durum==="bos"){S.adim="tart";ciz()}
  else if(S.adim==="tart"&&(r.durum==="sabit"||r.durum==="hareketli"))olctu(r);
  else if(S.adim==="cikar"&&r.durum==="bos"&&r.g<AYAR.bosG)qrAdimi();
  if(el("#iKg")){
    const g=S.sonuc&&S.adim!=="qr"?S.sonuc.g:r.g;el("#iKg").textContent=g==null?"—":fmt(g)+" g";
    el("#iHam").textContent=r.durum==="veri yok"?(S.bagli?"Terazi bağlı ama veri gelmiyor. Ayarlar'dan hızı değiştir.":"Terazi bağlı değil"):S.sim?(r.uyari||"Sanal terazi"):(r.uyari||("Teraziden gelen: "+S.ham));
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
  const b=S.bird,d=gun(),r=S.sonuc,al=S.al;
  try{
    const [ust,yan]=await Promise.all([foto("ust"),foto("yan")]);if(!S)return;
    const eksik=[!ust&&"üst",!yan&&AYAR.yan&&AYAR.yan!=="yok"&&"iç"].filter(Boolean);
    if(eksik.length&&eksikTamam!==true){dur(`${fmt(r.g)} g ölçüldü ama ${eksik.join(" ve ")} fotoğraf çekilemedi.`,[["Yeniden çek",()=>kaydet()],["Fotoğraf eksik kaydet",()=>kaydet(true)],["Vazgeç",cikar]]);return}
    if(!al){
      if(S.sim)throw new Error("Sanal terazi ağırlığı kaydedilmez");
      const p={w:String(r.g),date:dateOfDay(d)||todayISO(),at:new Date().toISOString(),wKaynak:r.durum==="elle"?"elle":"istasyon",wDurum:r.durum,wAralik:r.sapma==null?"":String(Math.round(r.sapma))};
      for(const [y,x] of [["top",ust],["side",yan]])if(x){const ref=await Store.putPhoto(x,b.id);if(ref)p[y]=ref}
      if(!await Store.patch("birds/"+b.id,{weeks:{["d"+d]:p}}))throw new Error("Kayıt yapılamadı");
    }
    if(!S)return;S.sayac++;S.liste.unshift(`${b.id} · ${fmt(r.g)} g · ${[ust,yan].filter(Boolean).length} fotoğraf · ${al?"alıştırma":"kaydedildi"}`);S.liste.length=Math.min(5,S.liste.length);S.son=`${b.id} · ${fmt(r.g)} g · ${[ust,yan].filter(Boolean).length} fotoğraf${al?" · alıştırma, kaydedilmedi":" · kaydedildi"}`;
    S.adim="cikar";ciz();
  }catch(e){if(S)dur("Kaydedilemedi: "+e.message,[["Tekrar dene",()=>kaydet()],["Vazgeç",cikar]])}
}
function elle(){S.gir=S.adim;ciz();const g=el("#iGir");g.value="";g.focus()}
function girildi(n){
  n=String(n).trim();if(!n)return;
  if(S.gir==="qr"){const id=normId(n);if(!ST.birds[id]){el("#iHam").textContent="";toast(id+" bulunamadı. Örnek: AT017");return}S.gir=null;S.yok=null;sec(id)}
  else{const g=num(n);if(!(g>0&&g<10000)){toast("Ağırlığı gram olarak yaz, örnek: 2480");return}S.gir=null;olctu({durum:"elle",g:Math.round(g)})}
}
/* Terazi ve etiket olmadan ekranı öğrenmek için */
function ornek(){sanal();const b=Object.values(ST.birds).find(x=>!x.status||x.status==="aktif");if(!b){toast("Kayıtlı birey yok");return}ata(b)}
function ciz(){
  if(!S||!el("#iNe"))return;const b=S.bird,a=el("#iPano"),kayitOk=S.adim==="cikar"&&S.sonuc;
  a.className="pano"+(kayitOk?" sabit":S.adim==="soru"?" uyari":"");
  el("#iSerit").className="serit"+(S.al?"":" gercek");el("#iMod").textContent=S.al?"ALIŞTIRMA: hiçbir şey kaydedilmez":"GERÇEK KAYIT: girdiklerin hayvanların sayfasına yazılır";el("#iModB").textContent=S.al?"Gerçek kayda geç":"Alıştırmaya dön";
  const n={qr:0,bosalt0:0,tart:1,kayit:2,soru:S.sonuc?2:b?1:0,cikar:3}[S.adim];
  document.querySelectorAll("#ist ol.adim li").forEach((x,i)=>{x.className=i===n?"on":i<n?"tamam":"";if(i===n)x.setAttribute("aria-current","step");else x.removeAttribute("aria-current")});
  el("#iKim").textContent=b?`${b.id} · ${gname(b.geno)} · Kümes ${b.pen??"?"}`:"Sıradaki hayvan";
  el("#iNe").textContent=S.gir==="qr"?"Hayvanın numarasını yaz, örnek: AT017":S.gir?"Ağırlığı gram olarak yaz":{qr:"Hayvanın QR etiketini kameraya göster.",bosalt0:"Terazi dolu görünüyor. Kasayı boşalt veya Dara al'a bas.",tart:"Hayvanı kasaya koy, kapağı kapat ve elini çek.",kayit:"Fotoğraf çekiliyor ve kaydediliyor…",soru:S.soru,cikar:S.sonuc?S.son+". Hayvanı çıkar.":"Kaydedilmedi. Hayvanı çıkar."}[S.adim];
  el("#iForm").hidden=!S.gir;el("#iGir").setAttribute("aria-label",S.gir==="qr"?"Hayvan numarası":"Ağırlık, gram");el("#iGir").inputMode=S.gir==="qr"?"text":"decimal";
  for(const h of ["#iGun","#iModB","#iKapat"])el(h).disabled=S.adim==="kayit";
  el("#iSay").textContent=S.sayac?`Bu oturumda ${S.sayac} tartım`:"";if(ST.pending.length)el("#iSay").textContent+=` · ${ST.pending.length} kayıt internet bekliyor`;
  const u=el("#iSon");u.textContent="";for(const x of S.liste){const li=document.createElement("li");li.textContent=x;u.appendChild(li)}
  const bt=S.gir?[]:S.adim==="soru"?S.dg.map((x,i)=>[x[0],x[1],i===0]):[
    ...(S.adim==="qr"?[...(S.al&&!S.bagli?[["Örnek hayvanla dene",ornek,true]]:[]),["Numarayı elle gir",elle]]:[]),
    ...(S.sim&&S.adim==="tart"?[["Sanal hayvanı koy",()=>{S.simT=Date.now();S.simG=Math.round((expectedW(S.bird,gun())||1000)*(.93+Math.random()*.14))},true]]:[]),
    ...(S.adim==="tart"?[["Ağırlığı elle gir",elle],["Başka hayvan",qrAdimi]]:[]),
    ...(["qr","bosalt0"].includes(S.adim)&&S.brut!=null&&!S.sim?[["Dara al (kasa boşken)",()=>{S.dara=S.brut;S.ok=[];toast("Dara alındı")}]]:[]),
    ...(S.sim&&S.adim==="cikar"?[["Sanal hayvanı çıkar",()=>{S.simG=0},true]]:[]),
    ...(S.adim==="cikar"?[["Sıradaki hayvan",()=>{if(S.sim)S.simG=0;qrAdimi()},!S.sim]]:[])];
  const k=el("#iBtn");k.textContent="";for(const [ad,f,ana] of bt){const x=document.createElement("button");x.type="button";x.textContent=ad;if(ana)x.className="ana";x.onclick=f;k.appendChild(x)}
}
/* Asıl uygulamanın çevrimdışı kopyası bu deneme sayfasıyla değişmesin diye onu yeniden önbelleğe aldırır */
if(/\/deneme\//.test(location.pathname))addEventListener("load",()=>setTimeout(()=>fetch("/pilictakip/index.html",{cache:"no-store"}).catch(()=>{}),3000));
window.IstasyonTest={veri,durum:()=>S};
})();
