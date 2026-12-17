# ULTRON · Gesture Studio

Interfaz web para detectar gestos de mano con MediaPipe en el navegador y enviar acciones permitidas al televisor Hisense VIDAA mediante un puente local en macOS.

## 1. Requisitos
- Mac en la misma red que la TV (192.168.0.156).
- Emparejamiento VIDAA ya realizado con `tv auth pair`.
- El CLI `tv` instalado en `~/ultron/.venv` mediante `vidaa-control`.
- Navegador moderno y permiso de cámara. La cámara requiere HTTPS o localhost.

## 2. Arrancar el puente local
En Terminal:
```bash
cd ~/ultron
source .venv/bin/activate
python -m pip install vidaa-control
```
Descarga este repositorio y ejecuta:
```bash
chmod +x start.sh
./start.sh
```
El puente queda en `http://127.0.0.1:8765`. No lo expongas a Internet ni cambies a `0.0.0.0` sin configurar autenticación y HTTPS.

## 3. Usar la web
Abre la web publicada por GitHub Pages o sirve los archivos en localhost. En Ajustes deja `http://127.0.0.1:8765`. Activa la cámara y prueba primero gestos suaves. Puedes reasignar comandos en Mis gestos.

## Privacidad y límites
- El vídeo se procesa localmente en el navegador; no se guarda ni se transmite al puente.
- El puente acepta únicamente acciones incluidas en una lista permitida, nunca comandos de shell enviados por el navegador.
- La detección usa reglas geométricas básicas; la iluminación, orientación y cámara afectan a la precisión.
- GitHub Pages solo aloja HTML/CSS/JS: no ejecuta `server.py`. El puente debe correr en el Mac.
- El acceso desde iPhone a la cámara necesita HTTPS y un puente accesible de forma segura; esta configuración inicial está pensada para usar la cámara del propio Mac.
