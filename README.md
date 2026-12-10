# 🥛 Gestor de Calidad de Leche

Aplicación web para monitorear la calidad de la leche en tiempo real: registra mediciones de sensores, las cruza con reglas de negocio y entrega diagnósticos con evidencia para que Operadores, Supervisores y Administradores decidan sobre cada lote sin esperar al laboratorio.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-000000?logo=jsonwebtokens&logoColor=white)
![Chart.js](https://img.shields.io/badge/Chart.js-4.x-FF6384?logo=chart.js&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue.svg)

> **Prototipo:** los sensores son simulados y los datos son de demostración. La lógica de calidad, roles y decisiones sí está implementada de extremo a extremo.

---

## 📋 Descripción

**Gestor de Calidad de Leche** digitaliza el control de calidad de un fundo lechero. Cada estanque recibe lecturas de pH, temperatura, conductividad y grasa; el motor de reglas las evalúa contra umbrales configurables y genera alertas y diagnósticos explicables. El panel muestra tendencias, permite registrar muestras, escalar alertas, tomar decisiones sobre los lotes y estimar el impacto financiero de la leche rechazada.

La aplicación es una SPA servida por Express, con autenticación JWT y tres roles con permisos diferenciados.

### Rutas de la aplicación

| Ruta | Descripción |
| --- | --- |
| `/` | Landing pública con la presentación del producto |
| `/login` | Inicio de sesión |
| `/app` | Panel principal (requiere sesión) |
| `/dashboard` | Alias de `/app` |
| `/api/*` | API REST |

---

## 🛠 Tecnologías

| Capa | Tecnología |
| --- | --- |
| Runtime | Node.js 18+ |
| Backend | Express 4 |
| Base de datos | MongoDB Atlas + Mongoose 8 |
| Autenticación | JWT (`jsonwebtoken`) + `bcrypt` |
| Frontend | HTML5, CSS3 y JavaScript vanilla (SPA con History API) |
| Gráficos | Chart.js 4 |
| Configuración | `dotenv` |
| Desarrollo | `nodemon` |
| Datos locales | `mongodb-memory-server` (fallback sin `MONGODB_URI`) |

---

## ✨ Características principales

### 👥 Tres roles con permisos diferenciados

| Rol | Responsabilidades |
| --- | --- |
| **Operador** | Registra muestras con instrumentos portátiles, revisa el estado de los estanques, genera reportes con motivo y consulta únicamente sus propios registros. |
| **Supervisor** | Revisa y escala alertas al Administrador, analiza tendencias, ingresa resultados de laboratorio y ajusta criterios de calidad. |
| **Administrador** | Decide sobre los lotes (aprobar, rechazar o enviar a laboratorio), ve el dashboard financiero, configura umbrales, gestiona usuarios y roles, y consulta el historial de estados. |

### 📡 Sensores simulados

- **pH**: detecta acidificación y posibles casos de mastitis.
- **Temperatura**: vigila la cadena de frío y el riesgo de multiplicación bacteriana (UFC).
- **Conductividad (CE 25 °C)**: compensada a 25 °C; valores altos sugieren mastitis y valores bajos, agua añadida.
- **Grasa**: se contrasta con el mínimo configurado y con los resultados de laboratorio.

### 🧠 Motor de reglas y diagnósticos

El sistema evalúa cada muestra y puede emitir siete diagnósticos, siempre acompañados de su evidencia:

1. **Lectura inválida** (`LECTURA_INVALIDA`)
2. **Cadena de frío** (`CADENA_FRIO`)
3. **Acidificación** (`ACIDIFICACION`)
4. **Sospecha de mastitis** (`SOSPECHA_MASTITIS`)
5. **Posible aguado** (`POSIBLE_AGUADO`)
6. **Grasa baja** (`GRASA_BAJA`)
7. **Problema de muestreo** (`MUESTREO`)

### 📊 Panel y toma de decisiones

- Semáforo de umbrales por estanque (dentro, cerca o sobre el límite).
- Tendencias de pH, temperatura, conductividad y grasa con Chart.js y línea de umbral.
- Bandeja de alertas para el Supervisor y bandeja de escalamientos para el Administrador.
- Flujo de estados de cada muestra: enviada → en revisión → aprobada / rechazada / escalada.
- Reportes del Operador con motivo y resumen del análisis.
- Decisiones del Administrador: aprobar lote, rechazar lote o derivar a laboratorio.
- Dashboard financiero: litros recibidos y rechazados, pérdida estimada y valorización por tramo.
- Gestión de usuarios y cambio de rol desde el panel.
- Historial de estados para trazabilidad de cada muestra.

### 🔐 Seguridad

- Contraseñas almacenadas con hash `bcrypt`.
- Sesión con JWT firmado y validado en cada request.
- Restauración de sesión mediante `GET /api/auth/me`.
- Rutas protegidas: el panel redirige a `/login` si no hay sesión válida.

### 🧭 Flujo del sistema

```mermaid
flowchart LR
    A[Sensores] --> B[Motor de reglas]
    B --> C[Diagnóstico + evidencia]
    C --> D[Alerta]
    D --> E[Operador / Supervisor]
    E --> F[Administrador decide]
    F --> G[Lote aprobado, rechazado o a laboratorio]
```

---

## 📦 Instalación local

### Requisitos

- **Node.js 18 o superior** (recomendado 20 LTS)
- **npm 9+**
- Una cuenta de **MongoDB Atlas** (o dejar `MONGODB_URI` vacío para usar la base en memoria)

### Pasos

```bash
# 1. Clonar el repositorio
git clone https://github.com/otrolemao/GESTOR-PH-FSC.git
cd GESTOR-PH-FSC

# 2. Instalar dependencias
npm install

# 3. Crear el archivo de entorno
cp .env.example .env
# En Windows PowerShell:
# Copy-Item .env.example .env

# 4. Editar .env con tu connection string y tu secreto
# 5. Arrancar el servidor
npm start
```

Abre **http://localhost:3001**.

### Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `MONGODB_URI` | Sí* | Connection string de MongoDB Atlas. |
| `JWT_SECRET` | Sí | Clave secreta para firmar los tokens JWT. |
| `PORT` | No | Puerto del servidor. Por defecto `3001`. |
| `SENSOR_INTERVALO_MS` | No | Intervalo del simulador externo. Por defecto `10000`. |

\* Si `MONGODB_URI` no está definido y no se ejecuta en Vercel, el backend levanta automáticamente una instancia de `mongodb-memory-server`. Es útil para pruebas, pero **los datos se pierden al reiniciar**.

Ejemplo de `.env`:

```env
MONGODB_URI=mongodb+srv://USUARIO:PASSWORD@cluster0.xxxxx.mongodb.net/fundo-san-carlos?retryWrites=true&w=majority
JWT_SECRET=una-clave-larga-y-aleatoria
PORT=3001
```

> ⚠️ Nunca subas tu archivo `.env` al repositorio. Ya está incluido en `.gitignore`.

### Scripts disponibles

| Comando | Descripción |
| --- | --- |
| `npm start` | Inicia el servidor con Node. |
| `npm run dev` | Inicia el servidor con recarga automática (`nodemon`). |
| `node scripts/sensor_simulator.js` | Ejecuta el simulador externo de sensores (opcional). |

Al primer arranque, el backend crea automáticamente los usuarios y los datos iniciales si no existen.

### Simulador de sensores (opcional)

El script `scripts/sensor_simulator.js` se conecta a la misma base de datos y, cada 10 segundos, inserta una lectura por cada sensor activo. Sirve para ver el panel alimentándose en tiempo real sin depender de instrumentos físicos.

```bash
node scripts/sensor_simulator.js
```

---

## 👥 Usuarios de prueba

La base se siembra automáticamente con estos usuarios:

| Usuario | Contraseña | Nombre | Rol |
| --- | --- | --- | --- |
| `admin` | `admin123` | Jorge Lema | Administrador |
| `supervisor` | `super123` | Carlos Rojas | Supervisor |
| `operador` | `oper123` | María González | Operador |

También se puede iniciar sesión con el correo institucional de cada usuario. Las credenciales son solo para desarrollo y demostración.

---

## 📁 Estructura del proyecto

```text
GESTOR-PH-FSC/
├── api/
│   └── index.js              # Servidor Express, modelos Mongoose, JWT y API REST
├── public/
│   ├── index.html            # Landing, login y panel SPA
│   ├── design.css            # Estilos del panel de la aplicación
│   └── landing.css           # Estilos de la landing pública
├── scripts/
│   └── sensor_simulator.js   # Simulador externo de sensores (opcional)
├── docs/
│   └── BACKLOG.md            # Backlog y documentación del proyecto
├── .env.example              # Plantilla de variables de entorno
├── package.json
├── vercel.json               # Configuración de despliegue
└── README.md
```

---

## 🔌 API principal

Todas las rutas protegidas requieren el header `Authorization: Bearer <token>`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Inicia sesión y devuelve un JWT. |
| `GET` | `/api/auth/me` | Devuelve el usuario de la sesión actual. |
| `GET` / `POST` | `/api/lotes` | Lista o crea estanques/lotes. |
| `GET` / `DELETE` | `/api/muestras` | Lista o elimina muestras. |
| `POST` | `/api/muestras/:id/transicion` | Cambia el estado de una muestra. |
| `PATCH` | `/api/muestras/:id/decision-admin` | Registra la decisión del Administrador. |
| `GET` | `/api/registros` | Historial de registros por parámetro. |
| `GET` | `/api/alertas/admin` | Bandeja de alertas y escalamientos. |
| `GET` / `PATCH` | `/api/config` | Consulta o actualiza umbrales. |
| `GET` / `PATCH` | `/api/usuarios` | Lista usuarios o cambia su rol. |

---

## 🖼 Capturas de pantalla

> Espacio reservado para las capturas del proyecto. Cuando las tengas, guárdalas en `docs/screenshots/` y descomenta el bloque.

<!--
| Landing pública | Inicio de sesión |
| --- | --- |
| ![Landing](docs/screenshots/landing.png) | ![Login](docs/screenshots/login.png) |

| Panel del Operador | Panel del Administrador |
| --- | --- |
| ![Operador](docs/screenshots/panel-operador.png) | ![Administrador](docs/screenshots/panel-admin.png) |
-->

| Vista | Qué muestra |
| --- | --- |
| Landing (`/`) | Propuesta de valor, sensores, diagnósticos y roles. |
| Login (`/login`) | Acceso con usuario o correo. |
| Panel Operador | Registro de muestras y reportes. |
| Panel Supervisor | Tendencias, alertas y escalamiento. |
| Panel Administrador | Decisiones, finanzas, umbrales y usuarios. |

---

## 🤝 Contribuir

1. Haz un fork del repositorio.
2. Crea una rama: `git checkout -b feature/mi-mejora`.
3. Haz tus cambios y verifica que el servidor arranque.
4. Abre un Pull Request describiendo el problema y la solución.

---

## 📄 Licencia

Distribuido bajo la licencia **MIT**. Consulta el archivo [`LICENSE`](LICENSE) para más detalles.

```text
MIT License

Copyright (c) 2026 Gestor de Calidad de Leche

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

Hecho con 🥛 y foco en la calidad desde el origen.
