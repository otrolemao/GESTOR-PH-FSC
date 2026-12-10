require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3001;
const publicDir = path.join(__dirname, '..', 'public');

app.use(cors());
app.use(express.json());
app.use(express.static(publicDir));

// ==========================================
// 1. CONFIGURACIÓN Y CONSTANTES
// ==========================================
const LOTES_INICIALES = [
  { codigo: 'ESTANQUE-A', descripcion: 'Estanque de frío principal', capacidad_litros: 2000 },
  { codigo: 'ESTANQUE-B', descripcion: 'Estanque de frío secundario', capacidad_litros: 1500 },
  { codigo: 'ESTANQUE-C', descripcion: 'Estanque de reserva', capacidad_litros: 1000 },
  { codigo: 'ESTANQUE-D', descripcion: 'Estanque de proceso', capacidad_litros: 2500 }
];
const TIPOS_SENSOR = ['pH', 'temperatura', 'conductividad', 'grasa'];
const CAMPO_POR_TIPO = { pH: 'ph', temperatura: 'temperatura', conductividad: 'conductividad', grasa: 'grasa' };
const UNIDADES = { pH: '', temperatura: '°C', conductividad: 'mS/cm', grasa: '%' };
const VOLUMENES_POR_LOTE = { 'ESTANQUE-A': 1000, 'ESTANQUE-B': 750, 'ESTANQUE-C': 500, 'ESTANQUE-D': 1500 };
const UMBRALES = { phCritico: 6.5, phMastitis: 6.9, temperatura: 6, conductividad: 5.5, grasa: 3.2 };
const ESTADOS_LOTE = ['APROBADO', 'RECHAZADO'];
// Flujo de estados de una muestra (lo dispara el Supervisor desde la tabla).
const TRANSICIONES_MUESTRA = {
  enviada: ['en_revision'],
  en_revision: ['aprobada', 'rechazada', 'escalada']
};
const ACCIONES_ALERTA = ['RECHAZAR_LOTE', 'LLAMAR_LABORATORIO', 'IGNORAR'];
const USUARIOS_INICIALES = [
  { id: 'u1', username: 'operador', nombre: 'María González', email: 'm.gonzalez@fundo.cl', rol: 'operador', password: 'oper123' },
  { id: 'u2', username: 'supervisor', nombre: 'Carlos Rojas', email: 'c.rojas@fundo.cl', rol: 'supervisor', password: 'super123' },
  { id: 'u3', username: 'admin', nombre: 'Jorge Lema', email: 'jorge.lema@fundo.cl', rol: 'admin', password: 'admin123' }
];

// ==========================================
// 2. MODELOS MONGOOSE
// ==========================================
const sensorSchema = new mongoose.Schema({
  sensorId: { type: String, required: true, unique: true },
  tipo: { type: String, required: true, enum: TIPOS_SENSOR },
  ubicacion: { type: String, required: true },
  activo: { type: Boolean, default: true }
});

const lecturaSchema = new mongoose.Schema({
  sensorId: { type: String, required: true, index: true },
  tipo: { type: String, required: true, enum: TIPOS_SENSOR },
  valor: { type: Number, required: true },
  unidad: { type: String, default: '' },
  fecha: { type: Date, default: Date.now, index: true }
});

const muestraSchema = new mongoose.Schema({
  lote: { type: String, required: true, default: 'ESTANQUE-A' },
  ph: { type: Number, required: true, min: 0, max: 14 },
  temperatura: { type: Number, required: true },
  conductividad: { type: Number, default: 4.8, min: 0 },
  grasa: { type: Number, default: 3.6, min: 0 },
  
  estado: { 
    type: String, 
    enum: ['borrador', 'enviada', 'en_revision', 'aprobada', 'rechazada', 'escalada'], 
    default: 'borrador' 
  },
  historialEstados: [{
    desde: String, hacia: String, usuario: String, rol: String, timestamp: { type: Date, default: Date.now }, motivo: String
  }],
  calidad: { type: String, required: true },
  estado_lote: { type: String, enum: ['APROBADO', 'RECHAZADO'], default: 'APROBADO' },
  precio_litro: { type: Number, required: true },
  total_estimado: { type: Number, required: true },
  fecha: { type: Date, default: Date.now, index: true },
  volumen_litros: { type: Number, default: 1000, min: 1 },
  origen: { type: String, enum: ['manual', 'sensor_mock'], default: 'sensor_mock' },
  // registrado_por guarda la IDENTIDAD canónica (rol o sensor) usada por los filtros.
  // registrado_por_nombre conserva el nombre visible para mostrar en pantalla.
  registrado_por: { type: String, default: 'sensor_esp8266_mock' },
  registrado_por_nombre: { type: String, trim: true }
}, { toJSON: { virtuals: true }, toObject: { virtuals: true } });

muestraSchema.virtual('valor_ph').get(function () { return this.ph; });

const alertaSchema = new mongoose.Schema({
  muestra_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Muestra', required: true },
  tipo: { type: String, required: true },
  parametro: { type: String, enum: ['pH', 'temperatura', 'conductividad', 'grasa'], default: 'pH' },
  unidad: { type: String },
  mensaje: { type: String, required: true },
  severidad: { type: String, required: true, enum: ['info', 'media', 'alta', 'critica'], default: 'media' },
  fecha: { type: Date, default: Date.now, index: true },
  lote: { type: String },
  valor_observado: { type: Number },
  umbral: { type: Number },
  destinatario: { type: String, enum: ['SUPERVISOR', 'ADMIN'], default: 'SUPERVISOR' },
  enviada_al_admin: { type: Boolean, default: false },
  enviada_por: { type: String },
  resuelta: { type: Boolean, default: false },
  accion: { type: String, enum: ACCIONES_ALERTA },
  detalle: { type: String },
  registrado_por: { type: String },
  registrado_por_nombre: { type: String, trim: true },
  valor_ph: { type: Number },
  temperatura: { type: Number }
});

const loteSchema = new mongoose.Schema({
  codigo: { type: String, required: true, unique: true },
  descripcion: { type: String, required: true },
  capacidad_litros: { type: Number, required: true, min: 1 },
  activo: { type: Boolean, default: true },
  estado: { type: String, enum: ESTADOS_LOTE, default: 'APROBADO' },
  fecha_creacion: { type: Date, default: Date.now }
});

const configSchema = new mongoose.Schema({
  clave: { type: String, required: true, unique: true, default: 'umbrales' },
  phCritico: { type: Number, required: true },
  phMastitis: { type: Number, required: true },
  temperatura: { type: Number, required: true },
  conductividad: { type: Number, default: 5.5 },
  grasa: { type: Number, default: 3.2 }
});

const analisisSchema = new mongoose.Schema({
  lote: { type: String, required: true, unique: true, index: true },
  descripcion: { type: String },
  volumen_litros: { type: Number },
  datos: { ph: { type: Number }, temperatura: { type: Number }, conductividad: { type: Number }, grasa: { type: Number } },
  evaluacion: {
    estado: { type: String },
    precio_litro: { type: Number },
    alertas: [{
      tipo: { type: String }, parametro: { type: String }, unidad: { type: String },
      mensaje: { type: String }, detalle: { type: String }, severidad: { type: String },
      valor_observado: { type: Number }, umbral: { type: Number }
    }]
  },
  escaneado_en: { type: Date, default: Date.now },
  registrado_por: { type: String },
  registrado_por_nombre: { type: String, trim: true },
  reportado_muestra_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Muestra', default: null }
});

const Sensor = mongoose.models.Sensor || mongoose.model('Sensor', sensorSchema);
const Lote = mongoose.models.Lote || mongoose.model('Lote', loteSchema);
const Lectura = mongoose.models.Lectura || mongoose.model('Lectura', lecturaSchema);
const Muestra = mongoose.models.Muestra || mongoose.model('Muestra', muestraSchema);
const Alerta = mongoose.models.Alerta || mongoose.model('Alerta', alertaSchema);
const Config = mongoose.models.Config || mongoose.model('Config', configSchema);
const AnalisisEnCurso = mongoose.models.AnalisisEnCurso || mongoose.model('AnalisisEnCurso', analisisSchema);

const usuarioSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  username: { type: String, required: true, unique: true },
  nombre: { type: String, required: true },
  email: { type: String, required: true },
  rol: { type: String, enum: ['operador', 'supervisor', 'admin'], required: true },
  password: { type: String, required: true }
});
const Usuario = mongoose.models.Usuario || mongoose.model('Usuario', usuarioSchema);

// ==========================================
// 3. LÓGICA DE CALIDAD
// ==========================================
function evaluarCalidad(ph, temperatura, conductividad, grasa) {
  const phNum = Number(ph);
  const tempNum = Number(temperatura);
  const condNum = conductividad === undefined || conductividad === null ? null : Number(conductividad);
  const grasaNum = grasa === undefined || grasa === null ? null : Number(grasa);
  const alertas = [];
  let estado = 'ÓPTIMO';
  let precio_litro = 450;

  if (phNum < UMBRALES.phCritico) {
    estado = 'CRÍTICO'; precio_litro = 0;
    alertas.push({ tipo: 'ph_critico', parametro: 'pH', unidad: '', mensaje: 'Leche cortada', detalle: `pH ${phNum.toFixed(2)} (crítico; límite ${UMBRALES.phCritico})`, severidad: 'critica', valor_observado: phNum, umbral: UMBRALES.phCritico });
  } else if (phNum > UMBRALES.phMastitis) {
    estado = 'SOSPECHA_MASTITIS'; precio_litro = 0;
    alertas.push({ tipo: 'sospecha_mastitis', parametro: 'pH', unidad: '', mensaje: 'Posible mastitis', detalle: `pH ${phNum.toFixed(2)} (sospecha de mastitis; límite ${UMBRALES.phMastitis})`, severidad: 'alta', valor_observado: phNum, umbral: UMBRALES.phMastitis });
  } else if (phNum <= 6.6) {
    estado = 'ATENCIÓN'; precio_litro = 400;
  }

  if (tempNum > UMBRALES.temperatura) alertas.push({ tipo: 'riesgo_acidificacion', parametro: 'temperatura', unidad: '°C', mensaje: 'Riesgo de acidificación', detalle: `Temperatura ${tempNum.toFixed(1)} °C (límite ${UMBRALES.temperatura} °C)`, severidad: 'media', valor_observado: tempNum, umbral: UMBRALES.temperatura });
  if (condNum !== null && Number.isFinite(condNum) && condNum > UMBRALES.conductividad) alertas.push({ tipo: 'alerta_conductividad', parametro: 'conductividad', unidad: 'mS/cm', mensaje: 'CE 25 °C elevada', detalle: `CE 25 °C ${condNum.toFixed(2)} (límite ${UMBRALES.conductividad})`, severidad: 'media', valor_observado: condNum, umbral: UMBRALES.conductividad });
  if (grasaNum !== null && Number.isFinite(grasaNum) && grasaNum > 0 && grasaNum < UMBRALES.grasa) alertas.push({ tipo: 'alerta_grasa', parametro: 'grasa', unidad: '%', mensaje: 'Grasa bajo mínimo', detalle: `Grasa ${grasaNum.toFixed(2)}% (mínimo ${UMBRALES.grasa}%)`, severidad: 'media', valor_observado: grasaNum, umbral: UMBRALES.grasa });

  return { estado, precio_litro, alertas };
}

async function cargarUmbrales() {
  const doc = await Config.findOne({ clave: 'umbrales' });
  if (!doc) { await Config.create({ clave: 'umbrales', ...UMBRALES }); return; }
  Object.assign(UMBRALES, { phCritico: doc.phCritico, phMastitis: doc.phMastitis, temperatura: doc.temperatura, conductividad: doc.conductividad ?? UMBRALES.conductividad, grasa: doc.grasa ?? UMBRALES.grasa });
}

function umbralMedicion(tipo) {
  if (tipo === 'pH') return { critico: UMBRALES.phCritico, mastitis: UMBRALES.phMastitis };
  return UMBRALES[tipo] || null;
}

function clasificarMedicion(tipo, valor) {
  const n = Number(valor);
  if (tipo === 'pH') {
    if (n < UMBRALES.phCritico) return 'CRÍTICO';
    if (n > UMBRALES.phMastitis) return 'SOSPECHA_MASTITIS';
    if (n <= 6.6) return 'ATENCIÓN';
    return 'ÓPTIMO';
  }
  const umbral = umbralMedicion(tipo);
  if (umbral === null) return 'SIN_DATOS';
  if (tipo === 'grasa') return n < umbral ? 'ALERTA' : 'NORMAL';
  return n > umbral ? 'ALERTA' : 'NORMAL';
}

// ==========================================
// 4. SENSORES
// ==========================================
// Los sensores se registran en la base de datos (asegurarSensores) y las
// lecturas provienen del script externo scripts/sensor_simulator.js, que
// inserta documentos en la colección Lectura.
async function asegurarSensores(codigosObjetivo = null) {
  const codigos = Array.isArray(codigosObjetivo) ? codigosObjetivo : (await Lote.find({ activo: true }).select('codigo')).map((l) => l.codigo);
  const operaciones = [];
  for (const lote of codigos) {
    for (const tipo of TIPOS_SENSOR) {
      operaciones.push({ updateOne: { filter: { sensorId: `${tipo.toUpperCase()}-${lote}` }, update: { $setOnInsert: { sensorId: `${tipo.toUpperCase()}-${lote}`, tipo, ubicacion: lote, activo: true } }, upsert: true } });
    }
  }
  if (operaciones.length) await Sensor.bulkWrite(operaciones);
  return Sensor.find().sort({ sensorId: 1 });
}

// ==========================================
// 5. CONEXIÓN DB Y SEED
// ==========================================
let mongoServer = null; 
let conexionEnCurso = null;

async function asegurarUsuarios() {
  for (const u of USUARIOS_INICIALES) {
    try {
      let usuario = await Usuario.findOne({ id: u.id });
      if (!usuario) {
        usuario = await Usuario.create({ ...u, password: await bcrypt.hash(u.password, 10) });
      } else if (!usuario.username) {
        usuario.username = u.username;
        await usuario.save();
      }
    } catch (err) { console.error('Error sembrando usuarios:', err.message); }
  }
}

async function asegurarDatosIniciales() {
  await cargarUmbrales();
  if (await Lote.countDocuments() === 0) await Lote.insertMany(LOTES_INICIALES);
  const sensores = await asegurarSensores();

  if (await Lectura.countDocuments() === 0) {
    const ahora = new Date(); 
    const porLote = new Map();
    LOTES_INICIALES.forEach(l => porLote.set(l.codigo, l));
    await Lectura.create(sensores.map((sensor) => {
      return { sensorId: sensor.sensorId, tipo: sensor.tipo, valor: { pH: 6.8, temperatura: 4.2, conductividad: 4.6, grasa: 3.6 }[sensor.tipo], unidad: UNIDADES[sensor.tipo], fecha: ahora };
    }));
  }
}

async function conectarDB() {
  if (mongoose.connection.readyState === 1) return;
  if (conexionEnCurso) return conexionEnCurso;
  conexionEnCurso = (async () => {
    if (process.env.MONGODB_URI) {
      await mongoose.connect(process.env.MONGODB_URI, { bufferCommands: false, serverSelectionTimeoutMS: 8000 });
    } else if (process.env.VERCEL || process.env.RENDER) {
      // En plataformas cloud la base en memoria no es viable: los datos se perderían.
      throw new Error('Falta MONGODB_URI. Configúrala en las variables de entorno del servicio.');
    } else {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    }
    await asegurarUsuarios();
    await asegurarDatosIniciales();
  })();
  try { await conexionEnCurso; } catch (err) { conexionEnCurso = null; throw err; }
}

// ==========================================
// 6. MIDDLEWARE Y RUTAS
// ==========================================
function normalizarRol(rol) {
  const valor = String(rol || '').trim().toLowerCase();
  return ['administrador', 'administrator'].includes(valor) ? 'admin' : valor;
}

// Identidad canónica del Operador: es lo que se guarda en registrado_por y lo que
// usan los filtros de /api/muestras y /api/registros.
const IDENTIDAD_OPERADOR = 'operador';
const NOMBRE_OPERADOR_POR_DEFECTO = 'Juan (Operador)';

// Tolerante con registros antiguos que guardaban el nombre visible ("Juan (Operador)")
// en vez de la identidad canónica.
function filtroOperador() {
  return { registrado_por: /operador/i };
}

// Separa la identidad (rol) del nombre visible que llega desde el cliente.
function identidadOperador(operador, nombreSugerido) {
  const nombre = String(nombreSugerido || operador || '').trim();
  return {
    registrado_por: IDENTIDAD_OPERADOR,
    registrado_por_nombre: nombre || NOMBRE_OPERADOR_POR_DEFECTO
  };
}

function rolDeSolicitud(req) {
  return normalizarRol(req.headers['x-rol'] || (req.body && req.body.rolSolicitante) || req.query.rol);
}

function exigirRol(req, res, esperado) {
  const rol = (req.usuario && req.usuario.rol) || rolDeSolicitud(req);
  if (rol === esperado || (Array.isArray(esperado) && esperado.includes(rol))) return true;
  res.status(403).json({ error: `Acción restringida.` });
  return false;
}

// Middleware de autenticación: valida el JWT (Authorization: Bearer) y
// adjunta req.usuario. Se exime /api/auth/login (y /api/auth/me se protege).
function autenticar(req, res, next) {
  if (req.path === '/auth/login') return next();
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Falta el token de autenticación.' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'fondo-san-carlos-secret');
    req.usuario = { id: payload.id, rol: payload.rol, nombre: payload.nombre };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }
}

app.use('/api', async (req, res, next) => {
  try { await conectarDB(); } catch (err) { return next(err); }
  autenticar(req, res, next);
});

// --- Rutas de Autenticación ---
app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'Faltan username o password.' });
    const usuario = await Usuario.findOne({ $or: [{ username }, { email: username }] });
    const ok = usuario ? await bcrypt.compare(password, usuario.password) : false;
    if (!usuario || !ok) return res.status(401).json({ error: 'Credenciales inválidas.' });
    const token = jwt.sign({ id: usuario.id, rol: usuario.rol, nombre: usuario.nombre }, process.env.JWT_SECRET || 'fondo-san-carlos-secret', { expiresIn: '1h' });
    res.json({ token, usuario: { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol } });
  } catch (err) { next(err); }
});

app.get('/api/auth/me', async (req, res, next) => {
  try {
    if (!req.usuario) return res.status(401).json({ error: 'No autenticado.' });
    res.json({ usuario: req.usuario });
  } catch (err) { next(err); }
});

// --- Rutas Principales ---
app.get('/api/lotes', async (req, res, next) => {
  try { res.json(await Lote.find({ activo: true }).sort({ codigo: 1 })); } catch (err) { next(err); }
});

app.post('/api/lotes', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    const codigoNorm = String(req.body.codigo || '').trim().toUpperCase().replace(/\s+/g, '-');
    const descNorm = String(req.body.descripcion || '').trim();
    const capNum = Number(req.body.capacidad_litros);
    if (!codigoNorm || codigoNorm.length < 2) return res.status(400).json({ error: 'Código inválido.' });
    if (!descNorm) return res.status(400).json({ error: 'Falta descripción.' });
    if (!Number.isFinite(capNum) || capNum <= 0) return res.status(400).json({ error: 'Capacidad inválida.' });
    if (await Lote.findOne({ codigo: codigoNorm })) return res.status(409).json({ error: 'El estanque ya existe.' });
    const nuevoLote = await Lote.create({ codigo: codigoNorm, descripcion: descNorm, capacidad_litros: Math.round(capNum), activo: true, estado: 'APROBADO' });
    await asegurarSensores([nuevoLote.codigo]);
    res.status(201).json(nuevoLote);
  } catch (err) { next(err); }
});

app.get('/api/muestras', async (req, res, next) => {
  try {
    const filtro = normalizarRol(req.query.rol) === 'operador' ? filtroOperador() : {};
    const muestras = await Muestra.find(filtro).sort({ fecha: -1 }).limit(500);
    const ids = muestras.map((m) => m._id);
    const alertas = await Alerta.find({ muestra_id: { $in: ids }, tipo: { $ne: 'notificacion_admin' } }).sort({ fecha: -1 });
    
    const porMuestra = new Map();
    for (const alerta of alertas) {
      const clave = String(alerta.muestra_id);
      if (!porMuestra.has(clave)) porMuestra.set(clave, []);
      porMuestra.get(clave).push({ _id: alerta._id, parametro: alerta.parametro || 'pH', tipo: alerta.tipo, mensaje: alerta.mensaje, detalle: alerta.detalle, severidad: alerta.severidad, valor_observado: alerta.valor_observado, umbral: alerta.umbral, unidad: alerta.unidad });
    }
    res.json(muestras.map((m) => ({ ...m.toObject(), alertas: porMuestra.get(String(m._id)) || [] })));
  } catch (err) { next(err); }
});


app.delete('/api/muestras', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    if (!req.body.ids || !Array.isArray(req.body.ids)) return res.status(400).json({ error: 'IDs requeridos.' });
    const idsValidos = req.body.ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
    await Muestra.deleteMany({ _id: { $in: idsValidos } });
    await Alerta.deleteMany({ muestra_id: { $in: idsValidos } });
    res.json({ eliminados: idsValidos.length });
  } catch (err) { next(err); }
});

// Transición de estado de una muestra (Tomar / Aprobar / Rechazar / Escalar del Supervisor).
app.post('/api/muestras/:id/transicion', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'supervisor')) return;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'ID de muestra inválido.' });
    const hacia = String(req.body.hacia || '').trim();
    const muestra = await Muestra.findById(req.params.id);
    if (!muestra) return res.status(404).json({ error: 'Muestra no encontrada.' });

    const permitidas = TRANSICIONES_MUESTRA[muestra.estado] || [];
    if (!permitidas.includes(hacia)) {
      return res.status(409).json({ error: `No se puede pasar de "${muestra.estado}" a "${hacia}".` });
    }

    const motivo = String(
      hacia === 'rechazada' ? (req.body.motivoRechazo || req.body.motivo || '')
        : hacia === 'escalada' ? (req.body.motivoEscalamiento || req.body.motivo || '')
          : (req.body.motivo || '')
    ).trim();
    if ((hacia === 'rechazada' || hacia === 'escalada') && !motivo) {
      return res.status(400).json({ error: hacia === 'rechazada' ? 'Falta el motivo del rechazo.' : 'Falta el motivo del escalamiento.' });
    }

    const nombreSupervisor = String(req.body.nombre || 'María (Supervisor)').trim();
    const desde = muestra.estado;
    muestra.estado = hacia;
    muestra.historialEstados.push({ desde, hacia, usuario: nombreSupervisor, rol: 'supervisor', motivo: motivo || undefined });
    await muestra.save();

    if (hacia === 'escalada') {
      await Alerta.create({
        muestra_id: muestra._id, lote: muestra.lote, tipo: 'notificacion_admin', parametro: 'pH',
        mensaje: `Supervisor escaló el lote ${muestra.lote}: ${motivo}`,
        detalle: `Muestra de ${muestra.lote} escalada al Administrador.`,
        severidad: 'alta', destinatario: 'ADMIN', enviada_al_admin: true, enviada_por: nombreSupervisor,
        resuelta: false, registrado_por: muestra.registrado_por, registrado_por_nombre: muestra.registrado_por_nombre,
        valor_ph: muestra.ph, temperatura: muestra.temperatura, fecha: new Date()
      });
    }

    res.json(muestra);
  } catch (err) { next(err); }
});

// Decisión final del Administrador sobre una muestra escalada.
// aprobar -> 'aprobada'; rechazar -> 'rechazada' (+ lote rechazado); laboratorio -> sigue 'escalada' con la decisión en el historial.
app.patch('/api/muestras/:id/decision-admin', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'ID de muestra inválido.' });
    const accion = String(req.body.accion || '').trim();
    if (!['aprobar', 'rechazar', 'laboratorio'].includes(accion)) return res.status(400).json({ error: 'Acción inválida.' });
    const motivo = String(req.body.motivo || '').trim();
    if (accion === 'rechazar' && !motivo) return res.status(400).json({ error: 'Falta el motivo del rechazo.' });

    const muestra = await Muestra.findById(req.params.id);
    if (!muestra) return res.status(404).json({ error: 'Muestra no encontrada.' });
    if (muestra.estado !== 'escalada') {
      return res.status(409).json({ error: `Solo se puede decidir sobre muestras escaladas (actual: ${muestra.estado}).` });
    }

    const nombreAdmin = String(req.body.nombre || 'Don Pedro (Admin)').trim();
    const hacia = accion === 'aprobar' ? 'aprobada' : accion === 'rechazar' ? 'rechazada' : 'escalada';
    muestra.estado = hacia;
    muestra.historialEstados.push({ desde: 'escalada', hacia, usuario: nombreAdmin, rol: 'admin', motivo: motivo || undefined });
    await muestra.save();

    // Propagar el estado al lote y a sus muestras ANTES de responder,
    // para que el cliente reciba estado_lote actualizado y no el valor previo.
    if (accion === 'aprobar' || accion === 'rechazar') {
      const estadoLote = accion === 'aprobar' ? 'APROBADO' : 'RECHAZADO';
      await Lote.updateMany({ codigo: muestra.lote }, { $set: { estado: estadoLote } });
      await Muestra.updateMany({ lote: muestra.lote }, { $set: { estado_lote: estadoLote } });
    }

    // Cerrar la escalación abierta (sale de la bandeja y del Centro de alertas del Admin).
    const notificacion = await Alerta.findOne({ muestra_id: muestra._id, tipo: 'notificacion_admin', destinatario: 'ADMIN', resuelta: false }).sort({ fecha: -1 });
    if (notificacion) {
      notificacion.resuelta = true;
      notificacion.accion = { aprobar: 'IGNORAR', rechazar: 'RECHAZAR_LOTE', laboratorio: 'LLAMAR_LABORATORIO' }[accion];
      await notificacion.save();
    }

    const muestraActualizada = await Muestra.findById(muestra._id);
    res.json(muestraActualizada || muestra);
  } catch (err) { next(err); }
});

// --- RUTAS POR PERFIL ---
// Lee las últimas lecturas de la colección Lectura para los lotes indicados
// y arma los escaneos (solo los lotes con las 4 lecturas disponibles).
async function escaneosDesdeLecturas(lotes) {
  const sensoresPorLote = new Map();
  const idsSensores = new Set();
  for (const loteDoc of lotes) {
    const sensores = await Sensor.find({ activo: true, ubicacion: loteDoc.codigo });
    sensoresPorLote.set(loteDoc.codigo, sensores);
    for (const s of sensores) idsSensores.add(s.sensorId);
  }
  const ultimasPorSensor = new Map();
  if (idsSensores.size) {
    const docs = await Lectura.find({ sensorId: { $in: [...idsSensores] } }).sort({ fecha: 1 });
    for (const d of docs) ultimasPorSensor.set(d.sensorId, d);
  }
  const escaneo = [];
  for (const loteDoc of lotes) {
    const sensores = sensoresPorLote.get(loteDoc.codigo) || [];
    const datos = {};
    let completo = true;
    for (const s of sensores) {
      const ultima = ultimasPorSensor.get(s.sensorId);
      if (!ultima) { completo = false; break; }
      datos[CAMPO_POR_TIPO[s.tipo]] = ultima.valor;
    }
    for (const tipo of TIPOS_SENSOR) {
      if (typeof datos[CAMPO_POR_TIPO[tipo]] === 'undefined') { completo = false; break; }
    }
    if (!completo) continue;
    const evaluacion = evaluarCalidad(datos.ph, datos.temperatura, datos.conductividad, datos.grasa);
    escaneo.push({
      lote: loteDoc.codigo, descripcion: loteDoc.descripcion,
      volumen_litros: VOLUMENES_POR_LOTE[loteDoc.codigo] || 1000,
      datos,
      evaluacion: evaluacion
    });
  }
  return escaneo;
}

app.get('/api/operador/escanear', async (req, res, next) => {
  try {
    let filtro = { activo: true };
    if (req.query.estanques) {
      const lista = req.query.estanques.split(',');
      filtro.codigo = { $in: lista };
    }

    const lotes = await Lote.find(filtro);
    res.json(await escaneosDesdeLecturas(lotes));
  } catch (err) { 
    console.error("Error en escanear:", err);
    res.status(500).json({ error: 'Error del servidor al escanear sensores.' }); 
  }
});

// Mismo formato que devuelve GET /escanear, más fecha y marca de reporte.
function escaneoDesdeAnalisis(doc) {
  return {
    lote: doc.lote, descripcion: doc.descripcion,
    volumen_litros: doc.volumen_litros,
    datos: doc.datos, evaluacion: doc.evaluacion,
    fecha: doc.escaneado_en, reportado_muestra_id: doc.reportado_muestra_id || null
  };
}

// Persiste el análisis en curso del Operador (1 snapshot por estanque, upsert).
app.post('/api/operador/analisis-en-curso', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'operador')) return;
    const escaneos = Array.isArray(req.body.escaneos) ? req.body.escaneos : [];
    if (!escaneos.length) return res.status(400).json({ error: 'Falta la lista de escaneos.' });
    const identidad = identidadOperador(req.body.operador, req.body.nombreOperador);

    const guardados = [];
    for (const e of escaneos) {
      const loteDoc = await Lote.findOne({ codigo: e.lote, activo: true });
      if (!loteDoc) return res.status(400).json({ error: `Lote no válido: ${e.lote}` });
      const doc = await AnalisisEnCurso.findOneAndUpdate(
        { lote: loteDoc.codigo },
        {
          $set: {
            descripcion: loteDoc.descripcion,
            volumen_litros: Number(e.volumen_litros) || VOLUMENES_POR_LOTE[loteDoc.codigo] || 1000,
            datos: e.datos || {},
            evaluacion: e.evaluacion || {},
            escaneado_en: new Date(),
            registrado_por: identidad.registrado_por,
            registrado_por_nombre: identidad.registrado_por_nombre,
            reportado_muestra_id: null
          }
        },
        { upsert: true, new: true }
      );
      guardados.push(escaneoDesdeAnalisis(doc));
    }
    res.status(201).json(guardados);
  } catch (err) { next(err); }
});

// Análisis en curso persistido (lo restauran Operador y Supervisor).
app.get('/api/operador/analisis-en-curso', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, ['operador', 'supervisor', 'admin'])) return;
    const docs = await AnalisisEnCurso.find().sort({ lote: 1 });
    res.json(docs.map(escaneoDesdeAnalisis));
  } catch (err) { next(err); }
});

// Apagar sensores: se borra todo el análisis en curso persistido.
app.delete('/api/operador/analisis-en-curso', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'operador')) return;
    const resultado = await AnalisisEnCurso.deleteMany({});
    res.json({ eliminados: resultado.deletedCount });
  } catch (err) { next(err); }
});

// Apagar lecturas de sensores (el "Apagar Sensores" del Operador)
app.delete('/api/operador/lecturas', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'operador')) return;
    const resultado = await Lectura.deleteMany({});
    res.json({ eliminadas: resultado.deletedCount });
  } catch (err) { next(err); }
});

app.post('/api/operador/registrar', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'operador')) return;
    const { lote, ph, temperatura, conductividad, grasa, volumen_litros, motivo, operador, nombreOperador } = req.body;
    const evaluacion = evaluarCalidad(ph, temperatura, conductividad, grasa);
    const identidad = identidadOperador(operador, nombreOperador);

    // Creamos la muestra DIRECTAMENTE como ENVIADA
    const muestra = await Muestra.create({
      lote, ph, temperatura, conductividad, grasa, 
      calidad: evaluacion.estado, 
      estado: 'enviada', 
      precio_litro: evaluacion.precio_litro, 
      total_estimado: Math.round(evaluacion.precio_litro * volumen_litros), 
      volumen_litros, 
      origen: 'manual', 
      registrado_por: identidad.registrado_por,
      registrado_por_nombre: identidad.registrado_por_nombre,
      fecha: new Date(),
      historialEstados: [{
        desde: 'borrador', hacia: 'enviada', usuario: identidad.registrado_por_nombre, rol: 'operador', motivo: motivo || 'Reporte generado'
      }]
    });

    for (const alerta of evaluacion.alertas) {
      await Alerta.create({ ...alerta, muestra_id: muestra._id, lote, ...identidad, valor_ph: ph, temperatura });
    }
    // El snapshot de ese estanque queda marcado como reportado (no se sugiere duplicar).
    await AnalisisEnCurso.updateOne({ lote }, { $set: { reportado_muestra_id: muestra._id } });
    res.status(201).json(muestra);
  } catch (err) { 
    console.error("Error al registrar desde operador:", err);
    next(err); 
  }
});

// (Resto de rutas)

app.get('/api/registros', async (req, res, next) => {
  try {
    const soloPropias = normalizarRol(req.query.rol) === 'operador';
    const [lecturas, muestras, sensores] = await Promise.all([
      soloPropias ? Promise.resolve([]) : Lectura.find().sort({ fecha: -1 }).limit(500),
      Muestra.find(soloPropias ? filtroOperador() : {}).sort({ fecha: -1 }).limit(500),
      Sensor.find().select('sensorId ubicacion')
    ]);
    const lotePorSensor = new Map(sensores.map((s) => [s.sensorId, s.ubicacion]));
    const registros = [];
    for (const lectura of lecturas) {
      const lote = lotePorSensor.get(lectura.sensorId);
      if (lote) registros.push({ fecha: lectura.fecha, lote, tipo: lectura.tipo, valor: lectura.valor, unidad: lectura.unidad, umbral: umbralMedicion(lectura.tipo), estado: clasificarMedicion(lectura.tipo, lectura.valor), origen: 'sensor', registrado_por: 'sensor_esp8266_mock' });
    }
    for (const muestra of muestras) {
      for (const [tipo, valor] of Object.entries({ pH: muestra.ph, temperatura: muestra.temperatura, conductividad: muestra.conductividad, grasa: muestra.grasa })) {
        if (valor === undefined || valor === null) continue;
        registros.push({ fecha: muestra.fecha, lote: muestra.lote, tipo, valor, unidad: UNIDADES[tipo], umbral: umbralMedicion(tipo), estado: clasificarMedicion(tipo, valor), origen: 'manual', registrado_por: muestra.registrado_por, registrado_por_nombre: muestra.registrado_por_nombre, muestra_id: muestra._id });
      }
    }
    registros.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    res.json(registros.slice(0, 500));
  } catch (err) { next(err); }
});


app.get('/api/alertas/admin', async (req, res, next) => {
  try { res.json(await Alerta.find({ destinatario: 'ADMIN', enviada_al_admin: true, resuelta: false }).sort({ fecha: -1 }).limit(50)); } catch (err) { next(err); }
});



app.get('/api/config', async (req, res, next) => {
  try {
    const doc = await Config.findOne({ clave: 'umbrales' }).lean();
    res.json(doc ? { phCritico: doc.phCritico, phMastitis: doc.phMastitis, temperatura: doc.temperatura, conductividad: doc.conductividad ?? UMBRALES.conductividad, grasa: doc.grasa ?? UMBRALES.grasa } : UMBRALES);
  } catch (err) { next(err); }
});

app.patch('/api/config', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    const actualizacion = {};
    for (const campo of ['phCritico', 'phMastitis', 'temperatura', 'conductividad', 'grasa']) {
      if (req.body[campo] !== undefined) {
        const valor = Number(req.body[campo]);
        if (!Number.isFinite(valor) || valor < 0) return res.status(400).json({ error: `Valor inválido para ${campo}.` });
        actualizacion[campo] = valor;
      }
    }
    const proximo = { ...UMBRALES, ...actualizacion };
    if (proximo.phCritico >= proximo.phMastitis || proximo.phMastitis > 14) return res.status(400).json({ error: 'El pH crítico debe ser menor que el pH de mastitis.' });
    Object.assign(UMBRALES, proximo);
    await Config.updateOne({ clave: 'umbrales' }, { $set: proximo }, { upsert: true });
    res.json(UMBRALES);
  } catch (err) { next(err); }
});

app.get('/api/usuarios', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    const usuarios = await Usuario.find().select('-password');
    res.json(usuarios);
  } catch (err) { next(err); }
});

app.patch('/api/usuarios/:id', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    const usuario = await Usuario.findOne({ id: req.params.id });
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const nuevoRol = normalizarRol(req.body.rol);
    if (!['operador', 'supervisor', 'admin'].includes(nuevoRol)) return res.status(400).json({ error: 'Rol no válido.' });
    usuario.rol = nuevoRol;
    await usuario.save();
    res.json(await Usuario.findOne({ id: req.params.id }).select('-password'));
  } catch (err) { next(err); }
});

// Rutas SPA: el cliente resuelve landing, login y panel.
app.get(['/', '/login', '/app', '/dashboard'], (req, res) =>
  res.sendFile(path.join(publicDir, 'index.html')));

app.use((err, req, res, next) => {
  console.error(err);
  if (err.name === 'ValidationError' || err.name === 'CastError') return res.status(400).json({ error: err.message });
  res.status(500).json({ error: err.message || 'Error interno del servidor.' });
});

// ==========================================
// 7. ARRANQUE
// ==========================================
if (require.main === module) {
  conectarDB().then(() => {
    app.listen(PORT, '0.0.0.0', () => console.log(`Servidor activo en el puerto ${PORT} (0.0.0.0)`));
  }).catch((err) => { console.error('Error al iniciar:', err); process.exit(1); });
  process.on('SIGINT', async () => { await mongoose.disconnect(); if (mongoServer) await mongoServer.stop(); process.exit(0); });
}

module.exports = app;
module.exports.evaluarCalidad = evaluarCalidad;
module.exports.conectarDB = conectarDB;