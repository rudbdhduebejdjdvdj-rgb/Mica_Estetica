#!/usr/bin/env python3
"""ULTRON local assistant core. Voice processing and Qwen stay on this Mac."""
from __future__ import annotations
import argparse, json, os, subprocess, uuid
from pathlib import Path
from typing import Optional
import requests, torch, torchaudio
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from faster_whisper import WhisperModel
from speechbrain.inference.speaker import EncoderClassifier

ROOT=Path(__file__).resolve().parent
DATA=ROOT/"ultron_data"; DATA.mkdir(exist_ok=True)
VOICE_PROFILE=DATA/"owner_voice.pt"
OLLAMA_URL=os.getenv("ULTRON_OLLAMA_URL","http://127.0.0.1:11434")
OLLAMA_MODEL=os.getenv("ULTRON_OLLAMA_MODEL","qwen3:0.6b")
TV_IP=os.getenv("ULTRON_TV_IP","192.168.0.156")
TV_CLI=os.getenv("ULTRON_TV_CLI",str(Path.home()/"ultron/.venv/bin/tv"))
TOKEN=os.getenv("ULTRON_TOKEN","")
VOICE_THRESHOLD=float(os.getenv("ULTRON_VOICE_THRESHOLD","0.68"))
ALLOWED={"home":["home"],"back":["back"],"up":["up"],"down":["down"],"left":["left"],"right":["right"],"ok":["ok"],"menu":["menu"],"volume_up":["volume","up"],"volume_down":["volume","down"],"mute":["mute"],"power":["power"],"youtube":["app","youtube"],"netflix":["app","netflix"],"prime":["app","prime video"],"disney":["app","disney+"]}
app=FastAPI(title="ULTRON Local Core",version="0.1.0")
app.add_middleware(CORSMiddleware,allow_origins=["*"],allow_methods=["*"],allow_headers=["*"])
whisper:Optional[WhisperModel]=None
speaker_model:Optional[EncoderClassifier]=None
class ChatInput(BaseModel):
    message:str

def auth(authorization:Optional[str]):
    if not TOKEN:
        raise HTTPException(503,"Configura ULTRON_TOKEN antes de iniciar el servidor.")
    if authorization!=f"Bearer {TOKEN}":
        raise HTTPException(401,"Token ULTRON incorrecto.")

def get_models():
    global whisper,speaker_model
    if whisper is None: whisper=WhisperModel("base",device="cpu",compute_type="int8")
    if speaker_model is None:
        speaker_model=EncoderClassifier.from_hparams(source="speechbrain/spkrec-ecapa-voxceleb",savedir=str(DATA/"spkrec-ecapa-voxceleb"),run_opts={"device":"cpu"})

def audio_embedding(path:str):
    get_models()
    waveform,sr=torchaudio.load(path)
    if waveform.shape[0]>1: waveform=waveform.mean(dim=0,keepdim=True)
    if sr!=16000: waveform=torchaudio.functional.resample(waveform,sr,16000)
    if waveform.shape[-1]<16000*3: raise HTTPException(400,"Necesito al menos 3 segundos de voz clara.")
    with torch.no_grad(): emb=speaker_model.encode_batch(waveform).squeeze().cpu()
    return torch.nn.functional.normalize(emb,dim=0)

def transcribe(path:str):
    get_models()
    segments,_=whisper.transcribe(path,language="es",vad_filter=True,beam_size=3)
    return " ".join(s.text.strip() for s in segments).strip()

def tv_action(action:str):
    args=ALLOWED.get(action)
    if not args: raise HTTPException(400,"Acción de TV no permitida.")
    try: p=subprocess.run([TV_CLI,"--ip",TV_IP,*args],capture_output=True,text=True,timeout=12)
    except Exception as e: raise HTTPException(502,f"No se pudo ejecutar el control de TV: {e}")
    if p.returncode: raise HTTPException(502,(p.stderr or p.stdout or "Error VIDAA")[-400:])
    return {"ok":True,"action":action}

def ask_qwen(message:str):
    system=("Eres ULTRON, asistente doméstico en español. Responde natural y brevemente. "
    "Si el usuario solicita una acción compatible con el televisor Hisense, devuelve una acción de esta lista: "
    "home, back, up, down, left, right, ok, menu, volume_up, volume_down, mute, power, youtube, netflix, prime, disney. "
    "Si no hace falta controlar la TV, action debe ser null. Devuelve SOLO JSON válido con reply y action. No inventes acciones.")
    try:
        r=requests.post(f"{OLLAMA_URL}/api/chat",json={"model":OLLAMA_MODEL,"stream":False,"format":"json","messages":[{"role":"system","content":system},{"role":"user","content":message}]},timeout=90)
        r.raise_for_status(); data=json.loads(r.json()["message"]["content"])
        reply=str(data.get("reply","No he entendido la orden.")); action=data.get("action")
        if action not in ALLOWED: action=None
        return reply,action
    except Exception as e: raise HTTPException(502,f"No puedo conectar con Qwen en Ollama: {e}")

def speak_mac(text:str):
    subprocess.Popen(["say",text[:500]],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

@app.get("/api/status")
def status():
    return {"ok":True,"assistant":"ULTRON","model":OLLAMA_MODEL,"voice_enrolled":VOICE_PROFILE.exists(),"tv_ip":TV_IP}

@app.post("/api/chat")
def chat(body:ChatInput,authorization:Optional[str]=Header(default=None)):
    auth(authorization); reply,action=ask_qwen(body.message)
    result=tv_action(action) if action else None
    speak_mac(reply)
    return {"reply":reply,"action":action,"tv_result":result}

@app.post("/api/tv/{action}")
def direct_tv(action:str,authorization:Optional[str]=Header(default=None)):
    auth(authorization); return tv_action(action)

@app.post("/api/voice/enroll")
async def enroll(file:UploadFile=File(...),authorization:Optional[str]=Header(default=None)):
    auth(authorization); suffix=Path(file.filename or "voice.wav").suffix or ".wav"
    temp=DATA/f"enroll_{uuid.uuid4().hex}{suffix}"; temp.write_bytes(await file.read())
    try:
        emb=audio_embedding(str(temp)); torch.save(emb,VOICE_PROFILE)
        return {"ok":True,"message":"Perfil de voz guardado localmente en este Mac."}
    finally: temp.unlink(missing_ok=True)

@app.post("/api/voice/command")
async def voice_command(file:UploadFile=File(...),authorization:Optional[str]=Header(default=None)):
    auth(authorization)
    if not VOICE_PROFILE.exists(): raise HTTPException(409,"Primero registra tu voz desde el panel de ULTRON.")
    suffix=Path(file.filename or "speech.wav").suffix or ".wav"
    temp=DATA/f"command_{uuid.uuid4().hex}{suffix}"; temp.write_bytes(await file.read())
    try:
        spoken=transcribe(str(temp))
        normalized=spoken.lower().replace("¡","").replace("¿","").strip(" .,!?;:")
        if not (normalized=="ultron" or normalized.startswith("ultron ")):
            return {"accepted":False,"reason":"No se ha detectado la palabra Ultron.","transcript":spoken}
        emb=audio_embedding(str(temp)); owner=torch.load(VOICE_PROFILE,map_location="cpu",weights_only=True)
        score=torch.nn.functional.cosine_similarity(emb.unsqueeze(0),owner.unsqueeze(0)).item()
        if score<VOICE_THRESHOLD:
            return {"accepted":False,"reason":"La voz no coincide con el perfil registrado.","transcript":spoken}
        command=normalized[len("ultron"):].strip(" ,.!?;:")
        if not command: return {"accepted":True,"reply":"Te escucho. ¿Qué necesitas?","transcript":spoken}
        reply,action=ask_qwen(command); result=tv_action(action) if action else None
        speak_mac(reply)
        return {"accepted":True,"transcript":spoken,"reply":reply,"action":action,"tv_result":result,"speaker_score":round(score,3)}
    finally: temp.unlink(missing_ok=True)

if __name__=="__main__":
    p=argparse.ArgumentParser(); p.add_argument("--host",default="0.0.0.0"); p.add_argument("--port",type=int,default=8780); a=p.parse_args()
    import uvicorn
    uvicorn.run(app,host=a.host,port=a.port)
