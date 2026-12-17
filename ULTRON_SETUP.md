# ULTRON · Asistente local (núcleo inicial)

Esta fase añade un backend local que conecta Qwen mediante Ollama, el televisor Hisense VIDAA, transcripción local y verificación probabilística del hablante.

## Requisitos
- macOS y entorno Python en ~/ultron/.venv
- Ollama activo y modelo Qwen descargado
- CLI tv disponible en ~/ultron/.venv/bin/tv
- ffmpeg recomendado: brew install ffmpeg

## Instalación
Desde la carpeta del proyecto, ejecuta: bash install_ultron.sh

Configura las variables:
- ULTRON_OLLAMA_MODEL=qwen3:0.6b
- ULTRON_TV_IP=192.168.0.156
- ULTRON_TOKEN=un_token_largo_aleatorio

Inicia con: ~/ultron/.venv/bin/python ultron_core.py

El backend escucha en el puerto 8780. Mantén el token privado y no expongas el puerto a Internet.

## Voz
La primera versión acepta una muestra de al menos 3 segundos para crear un perfil local de hablante. El audio temporal se elimina al terminar; se conserva el vector de voz en ultron_data/owner_voice.pt. Las órdenes deben empezar por «Ultron». La transcripción y la comparación se procesan en el Mac. La respuesta se reproduce con la voz local de macOS mediante say.

La verificación de hablante es probabilística, no autenticación de alta seguridad. Puede equivocarse con ruido, imitaciones o grabaciones; no debe autorizar operaciones sensibles.

## Estado real y siguiente integración
Este commit añade el núcleo del asistente, pero todavía NO completa la captura simultánea de cámara y micrófono del Mac y el iPhone. Falta la interfaz cliente multidispositivo, el envío seguro desde iPhone al Mac, el panel de registro de voz y pruebas reales de precisión y latencia. El acceso a cámara/micrófono en iPhone requiere HTTPS y el backend del Mac debe estar disponible mediante una conexión segura y autenticada. GitHub Pages por sí solo no ejecuta el backend local.

La interfaz de gestos existente se conserva sin sustituir sus reglas por un algoritmo nuevo en esta fase.
