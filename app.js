import {FilesetResolver, HandLandmarker} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const $ = s => document.querySelector(s);
const video = $("#video"), canvas = $("#overlay"), ctx = canvas.getContext("2d");
const defaults = {
  open_palm:"home", fist:"back", thumb_up:"volume_up", thumb_down:"volume_down",
  one:"ok", point_up:"up", point_down:"down", point_left:"left", point_right:"right",
  two:"mute", three:"menu", four:"home", pinch:"ok",
  swipe_left:"left", swipe_right:"right", swipe_up:"up", swipe_down:"down"
};
const labels = {
  open_palm:["✋","Palma abierta"], fist:["✊","Puño"],
  thumb_up:["👍","Pulgar arriba"], thumb_down:["👎","Pulgar abajo"],
  one:["☝️","Un dedo en diagonal"], point_up:["☝️","Dedo hacia arriba"],
  point_down:["👇","Dedo hacia abajo"], point_left:["👈","Dedo hacia la izquierda"],
  point_right:["👉","Dedo hacia la derecha"], two:["✌️","Dos dedos"], three:["🤟","Tres dedos"],
  four:["🖖","Cuatro dedos"], pinch:["🤏","Pinza"],
  swipe_left:["⬅️","Barrido izquierda"], swipe_right:["➡️","Barrido derecha"],
  swipe_up:["⬆️","Barrido arriba"], swipe_down:["⬇️","Barrido abajo"]
};
const commands = ["home","back","up","down","left","right","ok","menu","volume_up","volume_down","mute","power","youtube","netflix","prime","disney"];
const commandNames = {
  home:"Inicio",back:"Atrás",up:"Arriba",down:"Abajo",left:"Izquierda",right:"Derecha",
  ok:"Aceptar",menu:"Menú",volume_up:"Subir volumen",volume_down:"Bajar volumen",
  mute:"Silencio",power:"Encendido",youtube:"YouTube",netflix:"Netflix",prime:"Prime Video",disney:"Disney+"
};
let mappings = {...defaults};
try { mappings = {...defaults, ...JSON.parse(localStorage.getItem("ultron-maps") || "{}")}; } catch {}
let bridge = localStorage.getItem("ultron-bridge") || "http://127.0.0.1:8765";
let stream = null, landmarker = null, running = false, lastGesture = "", lastAt = 0;
let stableGesture = "", stableFrames = 0, lastVideoTime = -1, motionSamples = [], lastSwipeAt = 0;
const HOLD_REPEAT_START_MS = 300;
const HOLD_REPEAT_MIN_MS = 110;
const HOLD_ACCELERATION_MS = 1800;
const ONE_SHOT_COOLDOWN_MS = 500;
const NEUTRAL_REARM_MS = 180;
const MIN_STABLE_FRAMES = 3;
const REPEATABLE_ACTIONS = new Set(["volume_up","volume_down","up","down","left","right"]);
let lastRepeatAt = 0, holdStartedAt = 0, sendInFlight = false;
let actionLocked = false, neutralSince = 0, lastUiGesture = "", lastActionAt = 0;

function render() {
  $("#gesturePreview").innerHTML = Object.entries(labels).map(([k,v]) =>
    '<div class="gesture"><strong>'+v[0]+'</strong><span>'+v[1]+'</span></div>').join("");
  $("#mappingList").innerHTML = Object.entries(labels).map(([k,v]) =>
    '<div class="maprow"><label>'+v[0]+' &nbsp; '+v[1]+'</label><select data-map="'+k+'">'+
    commands.map(c=>'<option '+(mappings[k]===c?'selected':'')+' value="'+c+'">'+commandNames[c]+'</option>').join("")+
    '</select></div>').join("");
}
render();
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>showPage(b.dataset.page));
document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>showPage(b.dataset.goto));
function showPage(p) {
  document.querySelectorAll(".page").forEach(x=>x.classList.toggle("show",x.id===p));
  document.querySelectorAll(".nav").forEach(x=>x.classList.toggle("active",x.dataset.page===p));
  $("#pageTitle").textContent=({studio:"Estudio de gestos",gestures:"Mis gestos",remote:"Mando TV",settings:"Ajustes"})[p];
}
$("#mappingList").addEventListener("change",e=>{
  if(e.target.dataset.map){mappings[e.target.dataset.map]=e.target.value;localStorage.setItem("ultron-maps",JSON.stringify(mappings));}
});
$("#resetMappings").onclick=()=>{mappings={...defaults};localStorage.setItem("ultron-maps",JSON.stringify(mappings));render();};
$("#bridgeUrl").value=bridge;
$("#saveSettings").onclick=()=>{bridge=$("#bridgeUrl").value.trim().replace(/\/$/,"");localStorage.setItem("ultron-bridge",bridge);$("#settingsMsg").textContent="Ajustes guardados.";checkBridge();};

async function checkBridge() {
  try {
    const r=await fetch(bridge+"/api/status",{signal:AbortSignal.timeout(1800)});
    if(!r.ok)throw Error("HTTP "+r.status);
    $("#connection").textContent="Puente local conectado";
    $("#connection").previousElementSibling.style.background="#73e0d1";
  } catch {
    $("#connection").textContent="Puente local sin conectar";
    $("#connection").previousElementSibling.style.background="#e5b968";
  }
}
checkBridge();

async function send(cmd) {
  if(!cmd || sendInFlight)return;
  sendInFlight=true;
  try {
    const r=await fetch(bridge+"/api/action",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:cmd}),signal:AbortSignal.timeout(2500)
    });
    const j=await r.json();
    if(!r.ok)throw Error(j.error||"Error "+r.status);
    $("#lastAction").innerHTML=(commandNames[cmd]||cmd)+'<span>Orden ejecutada.</span>';
    $("#remoteMsg").textContent="Orden enviada: "+(commandNames[cmd]||cmd);
  } catch(e) { $("#remoteMsg").textContent="No se pudo enviar: "+e.message; }
  finally { sendInFlight=false; }
}
document.querySelectorAll("[data-cmd]").forEach(b=>b.onclick=()=>send(b.dataset.cmd));

const up = (lm,tip,pip) => lm[tip].y < lm[pip].y - .035;
function classify(l) {
  const index=up(l,8,6), middle=up(l,12,10), ring=up(l,16,14), pinky=up(l,20,18);
  const extended=[index,middle,ring,pinky].filter(Boolean).length;
  const thumbTip=l[4], thumbIp=l[3], thumbMcp=l[2];
  const palmWidth=Math.max(.001,Math.hypot(l[5].x-l[17].x,l[5].y-l[17].y));
  const pinchDistance=Math.hypot(l[4].x-l[8].x,l[4].y-l[8].y)/palmWidth;
  if(pinchDistance<.34)return "pinch";
  // Vertical thumb position is independent of whether the left or right hand is shown.
  const thumbUp=thumbTip.y < thumbMcp.y-.12;
  const thumbDown=thumbTip.y > thumbMcp.y+.12;
  const thumbSpread=Math.hypot(l[4].x-l[5].x,l[4].y-l[5].y)/palmWidth;
  if(extended===4)return thumbSpread>.48?"open_palm":"four";
  if(extended===0 && thumbUp)return "thumb_up";
  if(extended===0 && thumbDown)return "thumb_down";
  if(extended===0)return "fist";
  if(index&&!middle&&!ring&&!pinky) {
    // La dirección se calcula en coordenadas de la imagen usando el eje del índice.
    const dx=l[8].x-l[5].x, dy=l[8].y-l[5].y;
    if(Math.abs(dy)>Math.abs(dx)*1.15) {
      if(dy<-.08)return "point_up";
      if(dy>.08)return "point_down";
    }
    if(Math.abs(dx)>Math.abs(dy)*1.15) {
      if(dx<-.08)return "point_right";
      if(dx>.08)return "point_left";
    }
    return "one";
  }
  if(index&&middle&&!ring&&!pinky)return "two";
  if(index&&middle&&ring&&!pinky)return "three";
  return "";
}

function detectSwipe(l, now) {
  const x=l[9].x, y=l[9].y;
  motionSamples.push({x,y,t:now});
  while(motionSamples.length && now-motionSamples[0].t>260)motionSamples.shift();
  if(now-lastSwipeAt<650 || motionSamples.length<2)return "";
  const first=motionSamples[0], dt=now-first.t;
  if(dt<75)return "";
  const dx=x-first.x, dy=y-first.y;
  if(Math.abs(dx)>.16 && Math.abs(dx)>=Math.abs(dy)) {
    lastSwipeAt=now;motionSamples=[];return dx>0?"swipe_left":"swipe_right";
  }
  if(Math.abs(dy)>.16 && Math.abs(dy)>Math.abs(dx)) {
    lastSwipeAt=now;motionSamples=[];return dy>0?"swipe_down":"swipe_up";
  }
  return "";
}

async function start() {
  try {
    if(!navigator.mediaDevices?.getUserMedia)throw Error("La cámara necesita abrirse desde localhost o HTTPS.");
    $("#cameraMsg").textContent="Preparando cámara y modelo…";
    stream=await navigator.mediaDevices.getUserMedia({
      video:{facingMode:"user",width:{ideal:640},height:{ideal:480},frameRate:{ideal:30,max:30}},audio:false
    });
    video.srcObject=stream;await video.play();
    const vision=await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
    const options={baseOptions:{
      modelAssetPath:"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate:"GPU"
    },runningMode:"VIDEO",numHands:1,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.55};
    try { landmarker=await HandLandmarker.createFromOptions(vision,options); }
    catch { options.baseOptions.delegate="CPU";landmarker=await HandLandmarker.createFromOptions(vision,options); }
    running=true;stableGesture="";stableFrames=0;lastVideoTime=-1;motionSamples=[];
    lastGesture="";lastRepeatAt=0;holdStartedAt=0;actionLocked=false;neutralSince=0;lastUiGesture="";lastActionAt=0;
    $("#cameraMsg").textContent="Cámara activa. Haz gestos claros dentro del recuadro.";
    loop();
  } catch(e) { $("#cameraMsg").textContent="No se pudo activar: "+e.message; }
}
function stop() {
  running=false;actionLocked=false;neutralSince=0;lastRepeatAt=0;holdStartedAt=0;
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=null;video.srcObject=null;
  if(landmarker){landmarker.close();landmarker=null;}
  ctx.clearRect(0,0,canvas.width,canvas.height);
  $("#cameraMsg").textContent="Cámara detenida.";
}
$("#startCamera").onclick=start;$("#stopCamera").onclick=stop;

function loop() {
  if(!running)return;
  // Analiza solo cuando llega un fotograma nuevo de la cámara; no duplica inferencias.
  if(video.readyState>=2 && video.currentTime!==lastVideoTime) {
    lastVideoTime=video.currentTime;
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    const now=performance.now(), result=landmarker.detectForVideo(video,now);
    ctx.clearRect(0,0,canvas.width,canvas.height);

    if(result.landmarks?.length) {
      const l=result.landmarks[0];
      ctx.fillStyle="#73e0d1";
      for(const p of l){ctx.beginPath();ctx.arc(p.x*canvas.width,p.y*canvas.height,2.5,0,Math.PI*2);ctx.fill();}

      const g=detectSwipe(l,now)||classify(l);
      if(g===stableGesture)stableFrames++;else{stableGesture=g;stableFrames=1;lastRepeatAt=0;holdStartedAt=0;}
      const swipe=g.startsWith("swipe_");

      if(g) {
        neutralSince=0;
        if(g!==lastUiGesture) {
          const [emoji,name]=labels[g];
          $("#detected").innerHTML=emoji+" "+name+"<span>"+(swipe?"Movimiento detectado":"Gesto reconocido")+"</span>";
          $("#confidence").textContent="Detectado";
          lastUiGesture=g;
        }

        if(swipe) {
          // Los barridos son siempre acciones únicas, con bloqueo antirrepetición.
          if(!actionLocked && now-lastActionAt>=ONE_SHOT_COOLDOWN_MS) {
            actionLocked=true;lastGesture=g;lastActionAt=now;
            send(mappings[g]);
          }
        } else if(stableFrames>=MIN_STABLE_FRAMES) {
          const cmd=mappings[g];
          if(cmd && REPEATABLE_ACTIONS.has(cmd) && !actionLocked) {
            // Mantener el gesto acelera gradualmente, con un límite para no saturar el puente.
            if(!holdStartedAt)holdStartedAt=now;
            const progress=Math.min(1,(now-holdStartedAt)/HOLD_ACCELERATION_MS);
            const repeatInterval=Math.round(HOLD_REPEAT_START_MS-(HOLD_REPEAT_START_MS-HOLD_REPEAT_MIN_MS)*progress);
            if(!lastRepeatAt || now-lastRepeatAt>=repeatInterval) {
              lastRepeatAt=now;send(cmd);
            }
          } else if(!actionLocked && g!==lastGesture && now-lastActionAt>=ONE_SHOT_COOLDOWN_MS) {
            // Una orden por gesto. Para otra orden hay que pasar por posición neutral.
            actionLocked=true;lastGesture=g;lastActionAt=now;
            send(cmd);
          }
        }
      } else {
        holdStartedAt=0;
        if(lastUiGesture!=="neutral") {
          $("#detected").innerHTML="Mano detectada<span>Posición neutral: listo para otro gesto.</span>";
          $("#confidence").textContent="Rearmando";
          lastUiGesture="neutral";
        }
        lastRepeatAt=0;
        if(!neutralSince)neutralSince=now;
        if(now-neutralSince>=NEUTRAL_REARM_MS) {
          actionLocked=false;lastGesture="";
        }
      }
    } else {
      if(lastUiGesture!=="none") {
        $("#detected").innerHTML="Esperando una mano<span>Coloca la mano frente a la cámara.</span>";
        $("#confidence").textContent="—";
        lastUiGesture="none";
      }
      stableGesture="";stableFrames=0;lastGesture="";lastRepeatAt=0;holdStartedAt=0;
      actionLocked=false;neutralSince=0;motionSamples=[];
    }
  }
  requestAnimationFrame(loop);
}
window.addEventListener("beforeunload",stop);
