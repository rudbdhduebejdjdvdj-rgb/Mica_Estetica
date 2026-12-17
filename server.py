#!/usr/bin/env python3
"""Puente local ULTRON -> TV Hisense VIDAA. No ejecuta comandos arbitrarios."""
import argparse, json, subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
ALLOWED={"home":["home"],"back":["back"],"up":["up"],"down":["down"],"left":["left"],"right":["right"],"ok":["ok"],"menu":["menu"],"volume_up":["volume","up"],"volume_down":["volume","down"],"mute":["mute"],"power":["power"],"youtube":["app","youtube"],"netflix":["app","netflix"],"prime":["app","prime video"],"disney":["app","disney+"]}
class Handler(BaseHTTPRequestHandler):
 def send_json(self,code,data):
  body=json.dumps(data).encode();self.send_response(code);self.send_header("Content-Type","application/json");self.send_header("Access-Control-Allow-Origin","*");self.send_header("Access-Control-Allow-Headers","Content-Type");self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
 def do_OPTIONS(self): self.send_json(200,{"ok":True})
 def do_GET(self):
  if urlparse(self.path).path=="/api/status": self.send_json(200,{"ok":True,"device":"Hisense VIDAA","ip":self.server.tv_ip})
  else:self.send_json(404,{"error":"Not found"})
 def do_POST(self):
  if urlparse(self.path).path!="/api/action":return self.send_json(404,{"error":"Not found"})
  try:
   data=json.loads(self.rfile.read(int(self.headers.get("Content-Length",0)))); action=data.get("action"); args=ALLOWED.get(action)
   if not args:return self.send_json(400,{"error":"Acción no permitida"})
   cmd=[self.server.tv_cli,"--ip",self.server.tv_ip,*args]
   p=subprocess.run(cmd,capture_output=True,text=True,timeout=12)
   if p.returncode:return self.send_json(502,{"error":(p.stderr or p.stdout or "Fallo TV")[-500:]})
   self.send_json(200,{"ok":True,"action":action})
  except Exception as e:self.send_json(500,{"error":str(e)})
 def log_message(self,*a): pass
if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("--host",default="127.0.0.1");p.add_argument("--port",type=int,default=8765);p.add_argument("--tv-ip",default="192.168.0.156");p.add_argument("--tv-cli",default="tv");a=p.parse_args()
 s=ThreadingHTTPServer((a.host,a.port),Handler);s.tv_ip=a.tv_ip;s.tv_cli=a.tv_cli;print(f"ULTRON bridge http://{a.host}:{a.port} -> {a.tv_ip}",flush=True);s.serve_forever()
