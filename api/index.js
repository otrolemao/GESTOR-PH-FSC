require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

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
const UNIDADES = { pH: '', temperatura: '°C', conductividad: 'mS/cm', grasa: '%' };
const VOLUMENES_POR_LOTE = { 'ESTANQUE-A': 1000, 'ESTANQUE-B': 750, 'ESTANQUE-C': 500, 'ESTANQUE-D': 1500 };
const UMBRALES = { phCritico: 6.5, phMastitis: 6.9, temperatura: 6, conductividad: 5.5, grasa: 3.2 };
const ESTADOS_LOTE = ['APROBADO', 'RECHAZADO', 'EN_REVISION'];
// Flujo de estados de una muestra (lo dispara el Supervisor desde la tabla).
const TRANSICIONES_MUESTRA = {
  enviada: ['en_revision'],
  en_revision: ['aprobada', 'rechazada', 'escalada'],
  requiere_remuestreo: ['enviada']
};
const ACCIONES_ALERTA = ['RECHAZAR_LOTE', 'LLAMAR_LABORATORIO', 'IGNORAR'];
const USUARIOS_DEMO = [
  { id: 'u1', nombre: 'María González', email: 'm.gonzalez@fundo.cl', rol: 'operador' },
  { id: 'u2', nombre: 'Carlos Rojas', email: 'c.rojas@fundo.cl', rol: 'supervisor' },
  { id: 'u3', nombre: 'Jorge Lema', email: 'jorge.lema@fundo.cl', rol: 'admin' }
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
    enum: ['borrador', 'enviada', 'en_revision', 'aprobada', 'rechazada', 'requiere_remuestreo', 'escalada'], 
    default: 'borrador' 
  },
  historialEstados: [{
    desde: String, hacia: String, usuario: String, rol: String, timestamp: { type: Date, default: Date.now }, motivo: String
  }],
  versionDe: { type: mongoose.Schema.Types.ObjectId, ref: 'Muestra', default: null },
  calidad: { type: String, required: true }, 
  incidencia: { type: String, trim: true },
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

async function crearAlertasParaMuestra(muestra, evaluacion) {
  const creadas = [];
  for (const alerta of evaluacion.alertas) {
    creadas.push(await Alerta.create({ ...alerta, muestra_id: muestra._id, lote: muestra.lote, fecha: muestra.fecha || new Date(), registrado_por: muestra.registrado_por, registrado_por_nombre: muestra.registrado_por_nombre, valor_ph: muestra.ph, temperatura: muestra.temperatura, detalle: `${alerta.detalle || alerta.mensaje} en ${muestra.lote}.` }));
  }
  return creadas;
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
// 4. SIMULADOR
// ==========================================
function generarValor(tipo) {
  const r = Math.random();
  if (tipo === 'pH') return r < 0.55 ? +(6.65 + Math.random() * 0.27).toFixed(2) : r < 0.78 ? +(6.50 + Math.random() * 0.10).toFixed(2) : +(5.95 + Math.random() * 0.50).toFixed(2);
  if (tipo === 'temperatura') return r < 0.55 ? +(3.2 + Math.random() * 2.0).toFixed(1) : r < 0.78 ? +(5.2 + Math.random() * 1.8).toFixed(1) : +(7.0 + Math.random() * 3.5).toFixed(1);
  if (tipo === 'conductividad') return r < 0.8 ? +(4.3 + Math.random() * 0.9).toFixed(2) : +(5.6 + Math.random() * 1.2).toFixed(2);
  if (tipo === 'grasa') return r < 0.8 ? +(3.45 + Math.random() * 0.55).toFixed(2) : +(2.95 + Math.random() * 0.30).toFixed(2);
  throw new Error(`Tipo desconocido: ${tipo}`);
}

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

async function registrarLecturas(tipos) {
  const lotesActivos = await Lote.find({ activo: true }).sort({ codigo: 1 });
  if (!lotesActivos.length) return { lecturas: [], muestras: [], alertas: [] };
  const sensoresActivos = await Sensor.find({ activo: true });
  const sensoresObjetivo = sensoresActivos.filter((s) => tipos.includes(s.tipo));
  if (!sensoresObjetivo.length) return { lecturas: [], muestras: [], alertas: [] };

  const ahora = new Date();
  const lecturasNuevas = await Lectura.create(sensoresObjetivo.map((sensor) => ({ sensorId: sensor.sensorId, tipo: sensor.tipo, valor: generarValor(sensor.tipo), unidad: UNIDADES[sensor.tipo], fecha: ahora })));
  
  const ultimasPorSensor = new Map();
  for (const sensor of sensoresActivos) {
    const ultima = await Lectura.findOne({ sensorId: sensor.sensorId }).sort({ fecha: -1 });
    if (ultima) ultimasPorSensor.set(sensor.sensorId, ultima);
  }

  const muestras = []; const alertas = [];
  for (const loteDoc of lotesActivos) {
    const lote = loteDoc.codigo;
    const valorDe = (tipo) => { const sensor = sensoresActivos.find((s) => s.ubicacion === lote && s.tipo === tipo); return sensor && ultimasPorSensor.has(sensor.sensorId) ? ultimasPorSensor.get(sensor.sensorId).valor : null; };
    const ph = valorDe('pH'); const temperatura = valorDe('temperatura');
    if (ph === null || temperatura === null) continue;

    const conductividad = valorDe('conductividad') ?? generarValor('conductividad');
    const grasa = valorDe('grasa') ?? generarValor('grasa');
    const volumen_litros = VOLUMENES_POR_LOTE[lote] || Math.round(loteDoc.capacidad_litros * 0.5) || 1000;
    const evaluacion = evaluarCalidad(ph, temperatura, conductividad, grasa);

    const muestra = await Muestra.create({ 
      lote, ph, temperatura, conductividad, grasa, 
      calidad: evaluacion.estado, 
      estado: 'aprobada', 
      precio_litro: evaluacion.precio_litro, 
      total_estimado: Math.round(evaluacion.precio_litro * volumen_litros), 
      volumen_litros, 
      origen: 'sensor_mock', 
      registrado_por: 'sensor_esp8266_mock', 
      fecha: ahora 
    });
    muestras.push(muestra);
    alertas.push(...await crearAlertasParaMuestra(muestra, evaluacion));
  }
  return { lecturas: lecturasNuevas, muestras, alertas };
}

let simulacionEnCurso = false; 
let intervalosSimulacion = []; 
let simulacionIniciada = false;

function iniciarSimulacion() {
  if (simulacionIniciada || process.env.VERCEL) return;
  simulacionIniciada = true;
  const crearIntervalo = (tipos, etiqueta, periodo) => {
    intervalosSimulacion.push(setInterval(async () => {
      if (simulacionEnCurso || mongoose.connection.readyState !== 1) return;
      simulacionEnCurso = true;
      try { await registrarLecturas(tipos); } catch (err) { console.error(`Error simulación ${etiqueta}:`, err.message); } finally { simulacionEnCurso = false; }
    }, periodo));
  };
  crearIntervalo(['pH', 'temperatura', 'conductividad'], 'tiempo real', 10000);
  crearIntervalo(['grasa'], 'laboratorio', 60000);
}

function detenerSimulacion() { intervalosSimulacion.forEach(clearInterval); intervalosSimulacion = []; simulacionIniciada = false; }

// ==========================================
// 5. CONEXIÓN DB Y SEED
// ==========================================
let mongoServer = null; 
let conexionEnCurso = null;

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
    } else if (process.env.VERCEL) {
      throw new Error('Falta MONGODB_URI en Vercel.');
    } else {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    }
    await asegurarDatosIniciales();
    if (!process.env.VERCEL) iniciarSimulacion();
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
// usan los filtros de /api/muestras, /api/registros y el guard de /api/lotes/:id/separar.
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
  const rol = rolDeSolicitud(req);
  if (rol === esperado || (Array.isArray(esperado) && esperado.includes(rol))) return true;
  res.status(403).json({ error: `Acción restringida.` });
  return false;
}

app.use('/api', async (req, res, next) => {
  try { await conectarDB(); next(); } catch (err) { next(err); }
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

app.post('/api/muestras', async (req, res, next) => {
  try {
    const { lote = 'ESTANQUE-A', valor_ph, ph, temperatura, conductividad, grasa, volumen_litros, registrado_por = 'admin', incidencia = '' } = req.body;
    const loteDoc = await Lote.findOne({ codigo: lote, activo: true });
    if (!loteDoc) return res.status(400).json({ error: 'Lote no válido.' });

    const phNum = Number(ph === undefined ? valor_ph : ph);
    const tempNum = Number(temperatura);
    const volNum = Number(volumen_litros ?? VOLUMENES_POR_LOTE[lote] ?? loteDoc.capacidad_litros ?? 1000);
    const condNum = conductividad === undefined || conductividad === '' ? generarValor('conductividad') : Number(conductividad);
    const grasaNum = grasa === undefined || grasa === '' ? generarValor('grasa') : Number(grasa);

    if (!Number.isFinite(phNum) || phNum < 0 || phNum > 14) return res.status(400).json({ error: 'pH inválido.' });
    if (!Number.isFinite(tempNum)) return res.status(400).json({ error: 'Temperatura inválida.' });

    const evaluacion = evaluarCalidad(phNum, tempNum, condNum, grasaNum);
    const ahora = new Date();
    
    const muestra = await Muestra.create({
      lote: loteDoc.codigo, ph: +phNum.toFixed(2), temperatura: +tempNum.toFixed(1), conductividad: +condNum.toFixed(2), grasa: +grasaNum.toFixed(2),
      calidad: evaluacion.estado, 
      estado: 'aprobada', 
      precio_litro: evaluacion.precio_litro, total_estimado: Math.round(evaluacion.precio_litro * volNum), volumen_litros: volNum,
      incidencia: String(incidencia || '').trim(), estado_lote: 'APROBADO', origen: 'manual', registrado_por, fecha: ahora
    });
    const alertasCreadas = await crearAlertasParaMuestra(muestra, evaluacion);
    res.status(201).json({ ...muestra.toObject(), alertas: alertasCreadas });
  } catch (err) { next(err); }
});

app.delete('/api/muestras', async (req, res, next) => {
  try {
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

    if (accion === 'rechazar') {
      await Lote.updateMany({ codigo: muestra.lote }, { $set: { estado: 'RECHAZADO' } });
      await Muestra.updateMany({ lote: muestra.lote }, { $set: { estado_lote: 'RECHAZADO' } });
    }

    // Cerrar la escalación abierta (sale de la bandeja y del Centro de alertas del Admin).
    const notificacion = await Alerta.findOne({ muestra_id: muestra._id, tipo: 'notificacion_admin', destinatario: 'ADMIN', resuelta: false }).sort({ fecha: -1 });
    if (notificacion) {
      notificacion.resuelta = true;
      notificacion.accion = { aprobar: 'IGNORAR', rechazar: 'RECHAZAR_LOTE', laboratorio: 'LLAMAR_LABORATORIO' }[accion];
      await notificacion.save();
    }

    res.json(muestra);
  } catch (err) { next(err); }
});

// --- RUTAS POR PERFIL ---
app.get('/api/operador/escanear', async (req, res, next) => {
  try {
    let filtro = { activo: true };
    if (req.query.estanques) {
      const lista = req.query.estanques.split(',');
      filtro.codigo = { $in: lista };
    }

    const lotes = await Lote.find(filtro);
    const escaneo = lotes.map(loteDoc => {
      const lote = loteDoc.codigo;
      const ph = generarValor('pH');
      const temperatura = generarValor('temperatura');
      const conductividad = generarValor('conductividad');
      const grasa = generarValor('grasa');
      const evaluacion = evaluarCalidad(ph, temperatura, conductividad, grasa);
      
      return {
        lote: lote, descripcion: loteDoc.descripcion,
        volumen_litros: VOLUMENES_POR_LOTE[lote] || 1000,
        datos: { ph, temperatura, conductividad, grasa },
        evaluacion: evaluacion
      };
    });
    res.json(escaneo);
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

app.post('/api/operador/registrar', async (req, res, next) => {
  try {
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

app.post('/api/simular', async (req, res, next) => {
  try {
    const resultado = await registrarLecturas(TIPOS_SENSOR);
    res.status(201).json({ lecturas: resultado.lecturas.length, muestras: resultado.muestras, alertas: resultado.alertas });
  } catch (err) { next(err); }
});

app.get('/api/alertas/supervisor', async (req, res, next) => {
  try { res.json(await Alerta.find({ destinatario: 'SUPERVISOR', enviada_al_admin: false }).sort({ fecha: -1 }).limit(50)); } catch (err) { next(err); }
});

app.get('/api/alertas/admin', async (req, res, next) => {
  try { res.json(await Alerta.find({ destinatario: 'ADMIN', enviada_al_admin: true, resuelta: false }).sort({ fecha: -1 }).limit(50)); } catch (err) { next(err); }
});

app.patch('/api/alertas/:id/enviar', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'supervisor')) return;
    const alerta = await Alerta.findById(req.params.id);
    if (!alerta) return res.status(404).json({ error: 'Alerta no encontrada.' });
    const nombreSupervisor = String(req.body.nombre || 'María');
    await Alerta.updateMany({ muestra_id: alerta.muestra_id }, { $set: { enviada_al_admin: true, enviada_por: nombreSupervisor } });
    let notificacion = await Alerta.findOne({ muestra_id: alerta.muestra_id, destinatario: 'ADMIN' });
    if (!notificacion) {
      notificacion = await Alerta.create({ muestra_id: alerta.muestra_id, lote: alerta.lote, tipo: 'notificacion_admin', mensaje: `Alerta enviada por el supervisor: ${alerta.mensaje}`, detalle: alerta.detalle, severidad: alerta.severidad, destinatario: 'ADMIN', enviada_al_admin: true, enviada_por: nombreSupervisor, resuelta: false, registrado_por: alerta.registrado_por, registrado_por_nombre: alerta.registrado_por_nombre, valor_ph: alerta.valor_ph, temperatura: alerta.temperatura });
    } else { notificacion.enviada_al_admin = true; notificacion.enviada_por = nombreSupervisor; await notificacion.save(); }
    res.json(await Alerta.findById(alerta._id));
  } catch (err) { next(err); }
});

app.patch('/api/alertas/:id/resolver', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;
    const { accion } = req.body;
    if (!ACCIONES_ALERTA.includes(accion)) return res.status(400).json({ error: 'Acción inválida.' });
    const alerta = await Alerta.findById(req.params.id);
    if (!alerta) return res.status(404).json({ error: 'Alerta no encontrada.' });
    alerta.resuelta = true; alerta.accion = accion; await alerta.save();
    if (accion === 'RECHAZAR_LOTE' && alerta.lote) {
      await Lote.updateMany({ codigo: alerta.lote }, { $set: { estado: 'RECHAZADO' } });
      await Muestra.updateMany({ lote: alerta.lote }, { $set: { estado_lote: 'RECHAZADO' } });
    }
    res.json(alerta);
  } catch (err) { next(err); }
});

app.patch('/api/lotes/:id/separar', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'operador')) return;
    const filtro = mongoose.Types.ObjectId.isValid(req.params.id) ? { _id: req.params.id } : { codigo: req.params.id };
    const lote = await Lote.findOne(filtro);
    if (!lote) return res.status(404).json({ error: 'Lote no encontrado.' });
    if (!(await Muestra.exists({ lote: lote.codigo, ...filtroOperador() }))) return res.status(403).json({ error: 'No registraste muestras en este lote.' });
    
    lote.estado = 'RECHAZADO'; await lote.save();
    await Muestra.updateMany({ lote: lote.codigo }, { $set: { estado_lote: 'RECHAZADO' } });
    
    const alertaGrave = await Alerta.findOne({ lote: lote.codigo, tipo: { $ne: 'notificacion_admin' }, severidad: { $in: ['critica', 'alta'] }, ...filtroOperador() }).sort({ fecha: -1 }) || await Alerta.findOne({ lote: lote.codigo, tipo: { $ne: 'notificacion_admin' }, severidad: { $in: ['critica', 'alta'] } }).sort({ fecha: -1 });
    const muestraCritica = alertaGrave ? await Muestra.findById(alertaGrave.muestra_id) : null;
    if (muestraCritica) {
      const motivo = alertaGrave.parametro === 'pH' ? `pH crítico (${Number(muestraCritica.ph).toFixed(2)})` : `${alertaGrave.mensaje} (${alertaGrave.detalle})`;
      await Alerta.updateOne({ muestra_id: muestraCritica._id, tipo: 'notificacion_admin', destinatario: 'ADMIN' }, {
        $setOnInsert: { muestra_id: muestraCritica._id, lote: lote.codigo, tipo: 'notificacion_admin', mensaje: `Lote ${lote.codigo} rechazado por ${motivo}.`, detalle: alertaGrave.detalle ? `${alertaGrave.detalle} en ${lote.codigo}.` : `Temperatura: ${Number(muestraCritica.temperatura).toFixed(1)} °C.`, severidad: 'critica', destinatario: 'ADMIN', enviada_al_admin: false, resuelta: false, registrado_por: muestraCritica.registrado_por, registrado_por_nombre: muestraCritica.registrado_por_nombre, valor_ph: muestraCritica.ph, temperatura: muestraCritica.temperatura, fecha: new Date() }
      }, { upsert: true });
    }
    res.json(lote);
  } catch (err) { next(err); }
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

app.get('/api/usuarios', (req, res) => res.json(USUARIOS_DEMO));

app.patch('/api/usuarios/:id', (req, res) => {
  if (!exigirRol(req, res, 'admin')) return;
  const usuario = USUARIOS_DEMO.find((u) => u.id === req.params.id);
  if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado.' });
  const nuevoRol = normalizarRol(req.body.rol);
  if (!['operador', 'supervisor', 'admin'].includes(nuevoRol)) return res.status(400).json({ error: 'Rol no válido.' });
  usuario.rol = nuevoRol;
  res.json(usuario);
});

app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));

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
    app.listen(PORT, () => console.log(`Servidor activo en http://localhost:${PORT}`));
  }).catch((err) => { console.error('Error al iniciar:', err); process.exit(1); });
  process.on('SIGINT', async () => { detenerSimulacion(); await mongoose.disconnect(); if (mongoServer) await mongoServer.stop(); process.exit(0); });
}

module.exports = app;
module.exports.evaluarCalidad = evaluarCalidad;
module.exports.iniciarSimulacion = iniciarSimulacion;
module.exports.detenerSimulacion = detenerSimulacion;
module.exports.conectarDB = conectarDB;