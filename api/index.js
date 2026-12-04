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
// 1. CONFIGURACIÓN DE SENSORES Y UMBRALES
// ==========================================
const LOTES_INICIALES = [
  { codigo: 'ESTANQUE-A', descripcion: 'Estanque de frío principal', capacidad_litros: 2000 },
  { codigo: 'ESTANQUE-B', descripcion: 'Estanque de frío secundario', capacidad_litros: 1500 }
];
const TIPOS_SENSOR = ['pH', 'temperatura', 'conductividad', 'RCS', 'UFC', 'proteina'];
const TIPOS_TIEMPO_REAL = ['pH', 'temperatura', 'conductividad'];
const TIPOS_LABORATORIO = ['RCS', 'UFC', 'proteina'];
const UNIDADES = {
  pH: 'pH',
  temperatura: '°C',
  conductividad: 'mS/cm',
  RCS: 'cel/mL',
  UFC: 'UFC/mL',
  proteina: '%'
};
const VOLUMENES_POR_LOTE = {
  'ESTANQUE-A': 1000,
  'ESTANQUE-B': 750
};
const UMBRALES = {
  phCritico: 6.5,
  phMastitis: 6.9,
  rcs: 200000,
  ufc: 100000,
  temperatura: 6,
  conductividad: 5.5,
  proteina: 3.1
};
const ESTADOS_LOTE = ['APROBADO', 'RECHAZADO', 'EN_REVISION'];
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
  unidad: { type: String, required: true },
  fecha: { type: Date, default: Date.now, index: true }
});

const muestraSchema = new mongoose.Schema({
  lote: { type: String, required: true, default: 'ESTANQUE-A' },
  ph: { type: Number, required: true, min: 0, max: 14 },
  temperatura: { type: Number, required: true },
  conductividad: { type: Number, default: 4.8, min: 0 },
  rcs: { type: Number, default: 0, min: 0 },
  ufc: { type: Number, default: 0, min: 0 },
  proteina: { type: Number, default: 3.35, min: 0 },
  estado: { type: String, required: true },
  incidencia: { type: String, trim: true },
  estado_lote: { type: String, enum: ['APROBADO', 'RECHAZADO'], default: 'APROBADO' },
  precio_litro: { type: Number, required: true },
  total_estimado: { type: Number, required: true },
  fecha: { type: Date, default: Date.now, index: true },
  volumen_litros: { type: Number, default: 1000, min: 1 },
  origen: { type: String, enum: ['manual', 'sensor_mock'], default: 'sensor_mock' },
  registrado_por: { type: String, default: 'sensor_esp8266_mock' },
  operador_nombre: { type: String, trim: true, maxlength: 100 }
}, { toJSON: { virtuals: true }, toObject: { virtuals: true } });

muestraSchema.virtual('valor_ph').get(function () {
  return this.ph;
});

const alertaSchema = new mongoose.Schema({
  muestra_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Muestra', required: true },
  tipo: { type: String, required: true },
  parametro: { type: String, enum: ['pH', 'temperatura', 'conductividad', 'RCS', 'UFC', 'proteina'], default: 'pH' },
  unidad: { type: String },
  mensaje: { type: String, required: true },
  severidad: {
    type: String,
    required: true,
    enum: ['info', 'media', 'alta', 'critica'],
    default: 'media'
  },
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
  rcs: { type: Number, required: true },
  ufc: { type: Number, required: true },
  temperatura: { type: Number, required: true },
  conductividad: { type: Number, default: 5.5 },
  proteina: { type: Number, default: 3.1 }
});

const Sensor = mongoose.models.Sensor || mongoose.model('Sensor', sensorSchema);
const Lote = mongoose.models.Lote || mongoose.model('Lote', loteSchema);
const Lectura = mongoose.models.Lectura || mongoose.model('Lectura', lecturaSchema);
const Muestra = mongoose.models.Muestra || mongoose.model('Muestra', muestraSchema);
const Alerta = mongoose.models.Alerta || mongoose.model('Alerta', alertaSchema);
const Config = mongoose.models.Config || mongoose.model('Config', configSchema);

const limitesIniciales = { phMin: 6.5, phMax: 6.9, temperaturaMax: 6, rcsMax: 200000, ufcMax: 100000 };
const ConfiguracionAlertas = mongoose.model('ConfiguracionAlertas', new mongoose.Schema({
  clave: { type: String, unique: true },
  phMin: Number, phMax: Number, temperaturaMax: Number, rcsMax: Number, ufcMax: Number,
  actualizado: { type: Date, default: Date.now }
}));
const Revision = mongoose.model('Revision', new mongoose.Schema({
  muestra_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Muestra', required: true, index: true },
  lote: { type: String, required: true },
  accion: { type: String, enum: ['supervisar', 'cancelar', 'liberar'], required: true },
  motivo: { type: String, required: true, maxlength: 1000 },
  supervisor: { type: String, required: true, maxlength: 100 },
  fecha: { type: Date, default: Date.now, index: true },
  captura: { ph: Number, temperatura: Number, rcs: Number, ufc: Number, fecha: Date },
  limites: { phMin: Number, phMax: Number, temperaturaMax: Number, rcsMax: Number, ufcMax: Number }
}));

async function obtenerLimites() {
  return await ConfiguracionAlertas.findOne({ clave: 'supervisor' }).lean() || limitesIniciales;
}

function incidenciasMuestra(muestra, limites) {
  const incidencias = [];
  if (muestra.ph < limites.phMin || muestra.ph > limites.phMax) incidencias.push('pH fuera de rango');
  if (muestra.temperatura > limites.temperaturaMax) incidencias.push('Temperatura elevada');
  if (muestra.rcs > limites.rcsMax) incidencias.push('RCS elevado');
  if (muestra.ufc > limites.ufcMax) incidencias.push('UFC elevado');
  return incidencias;
}


// ==========================================
// 3. LÓGICA DE CALIDAD
// ==========================================
function evaluarCalidad(ph, temperatura, rcs, ufc, conductividad, proteina) {
  const phNum = Number(ph);
  const tempNum = Number(temperatura);
  const rcsNum = Number(rcs || 0);
  const ufcNum = Number(ufc || 0);
  const condNum = conductividad === undefined || conductividad === null ? null : Number(conductividad);
  const protNum = proteina === undefined || proteina === null ? null : Number(proteina);
  const alertas = [];

  let estado = 'ÓPTIMO';
  let precio_litro = 450;

  if (phNum < UMBRALES.phCritico) {
    estado = 'CRÍTICO';
    precio_litro = 0;
    alertas.push({
      tipo: 'ph_critico',
      parametro: 'pH',
      unidad: 'pH',
      mensaje: 'Leche cortada',
      detalle: `pH ${phNum.toFixed(2)} (crítico; límite ${UMBRALES.phCritico})`,
      severidad: 'critica',
      valor_observado: phNum,
      umbral: UMBRALES.phCritico
    });
  } else if (phNum > UMBRALES.phMastitis) {
    estado = 'SOSPECHA_MASTITIS';
    precio_litro = 0;
    alertas.push({
      tipo: 'sospecha_mastitis',
      parametro: 'pH',
      unidad: 'pH',
      mensaje: 'Posible mastitis',
      detalle: `pH ${phNum.toFixed(2)} (sospecha de mastitis; límite ${UMBRALES.phMastitis})`,
      severidad: 'alta',
      valor_observado: phNum,
      umbral: UMBRALES.phMastitis
    });
  } else if (phNum <= 6.6) {
    estado = 'ATENCIÓN';
    precio_litro = 400;
  }

  if (rcsNum > UMBRALES.rcs) {
    alertas.push({
      tipo: 'alerta_sanitaria',
      parametro: 'RCS',
      unidad: 'cel/mL',
      mensaje: 'Sanidad: mastitis',
      detalle: `RCS ${rcsNum.toLocaleString('es-CL')} cel/mL (límite ${UMBRALES.rcs.toLocaleString('es-CL')})`,
      severidad: 'alta',
      valor_observado: rcsNum,
      umbral: UMBRALES.rcs
    });
  }

  if (ufcNum > UMBRALES.ufc) {
    alertas.push({
      tipo: 'alerta_higiene',
      parametro: 'UFC',
      unidad: 'UFC/mL',
      mensaje: 'Higiene: revisar ordeño/enfriamiento',
      detalle: `UFC ${ufcNum.toLocaleString('es-CL')} UFC/mL (límite ${UMBRALES.ufc.toLocaleString('es-CL')})`,
      severidad: 'media',
      valor_observado: ufcNum,
      umbral: UMBRALES.ufc
    });
  }

  if (tempNum > UMBRALES.temperatura) {
    alertas.push({
      tipo: 'riesgo_acidificacion',
      parametro: 'temperatura',
      unidad: '°C',
      mensaje: 'Riesgo de acidificación',
      detalle: `Temperatura ${tempNum.toFixed(1)} °C (límite ${UMBRALES.temperatura} °C)`,
      severidad: 'media',
      valor_observado: tempNum,
      umbral: UMBRALES.temperatura
    });
  }

  if (condNum !== null && Number.isFinite(condNum) && condNum > UMBRALES.conductividad) {
    alertas.push({
      tipo: 'alerta_conductividad',
      parametro: 'conductividad',
      unidad: 'mS/cm',
      mensaje: 'Conductividad elevada',
      detalle: `Conductividad ${condNum.toFixed(2)} mS/cm (límite ${UMBRALES.conductividad} mS/cm)`,
      severidad: 'media',
      valor_observado: condNum,
      umbral: UMBRALES.conductividad
    });
  }

  if (protNum !== null && Number.isFinite(protNum) && protNum > 0 && protNum < UMBRALES.proteina) {
    alertas.push({
      tipo: 'alerta_proteina',
      parametro: 'proteina',
      unidad: '%',
      mensaje: 'Proteína bajo mínimo óptimo',
      detalle: `Proteína ${protNum.toFixed(2)}% (mínimo ${UMBRALES.proteina}%)`,
      severidad: 'media',
      valor_observado: protNum,
      umbral: UMBRALES.proteina
    });
  }

  return { estado, precio_litro, alertas };
}

async function crearAlertasParaMuestra(muestra, evaluacion) {
  const creadas = [];
  for (const alerta of evaluacion.alertas) {
    creadas.push(await Alerta.create({
      ...alerta,
      muestra_id: muestra._id,
      lote: muestra.lote,
      fecha: muestra.fecha || new Date(),
      registrado_por: muestra.registrado_por,
      valor_ph: muestra.ph,
      temperatura: muestra.temperatura,
      detalle: `${alerta.detalle || alerta.mensaje} en ${muestra.lote}.`
    }));
  }
  return creadas;
}

async function cargarUmbrales() {
  const doc = await Config.findOne({ clave: 'umbrales' });
  if (!doc) {
    await Config.create({ clave: 'umbrales', ...UMBRALES });
    return;
  }
  Object.assign(UMBRALES, {
    phCritico: doc.phCritico,
    phMastitis: doc.phMastitis,
    rcs: doc.rcs,
    ufc: doc.ufc,
    temperatura: doc.temperatura,
    conductividad: doc.conductividad ?? UMBRALES.conductividad,
    proteina: doc.proteina ?? UMBRALES.proteina
  });
}

function umbralMedicion(tipo) {
  if (tipo === 'pH') return { critico: UMBRALES.phCritico, mastitis: UMBRALES.phMastitis };
  if (tipo === 'temperatura') return UMBRALES.temperatura;
  if (tipo === 'conductividad') return UMBRALES.conductividad;
  if (tipo === 'RCS') return UMBRALES.rcs;
  if (tipo === 'UFC') return UMBRALES.ufc;
  if (tipo === 'proteina') return UMBRALES.proteina;
  return null;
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
  if (tipo === 'proteina') return n < umbral ? 'ALERTA' : 'NORMAL';
  return n > umbral ? 'ALERTA' : 'NORMAL';
}

// ==========================================
// 4. SIMULADOR DE MÚLTIPLES SENSORES
// ==========================================
function generarValor(tipo) {
  const r = Math.random();

  if (tipo === 'pH') {
    if (r < 0.55) return +(6.65 + Math.random() * 0.27).toFixed(2);
    if (r < 0.78) return +(6.50 + Math.random() * 0.10).toFixed(2);
    return +(5.95 + Math.random() * 0.50).toFixed(2);
  }
  if (tipo === 'temperatura') {
    if (r < 0.55) return +(3.2 + Math.random() * 2.0).toFixed(1);
    if (r < 0.78) return +(5.2 + Math.random() * 1.8).toFixed(1);
    return +(7.0 + Math.random() * 3.5).toFixed(1);
  }
  if (tipo === 'conductividad') {
    return r < 0.8
      ? +(4.3 + Math.random() * 0.9).toFixed(2)
      : +(5.6 + Math.random() * 1.2).toFixed(2);
  }
  if (tipo === 'RCS') {
    return r < 0.8
      ? Math.round(60000 + Math.random() * 120000)
      : Math.round(210000 + Math.random() * 140000);
  }
  if (tipo === 'UFC') {
    return r < 0.8
      ? Math.round(10000 + Math.random() * 70000)
      : Math.round(110000 + Math.random() * 140000);
  }
  if (tipo === 'proteina') {
    return r < 0.8
      ? +(3.20 + Math.random() * 0.45).toFixed(2)
      : +(2.78 + Math.random() * 0.28).toFixed(2);
  }
  throw new Error(`Tipo de sensor desconocido: ${tipo}`);
}

async function asegurarSensores(codigosObjetivo = null) {
  const codigos = Array.isArray(codigosObjetivo)
    ? codigosObjetivo
    : (await Lote.find({ activo: true }).select('codigo')).map((l) => l.codigo);

  const operaciones = [];
  for (const lote of codigos) {
    for (const tipo of TIPOS_SENSOR) {
      const sensorId = `${tipo.toUpperCase()}-${lote}`;
      operaciones.push({
        updateOne: {
          filter: { sensorId },
          update: { $setOnInsert: { sensorId, tipo, ubicacion: lote, activo: true } },
          upsert: true
        }
      });
    }
  }
  if (operaciones.length) await Sensor.bulkWrite(operaciones);
  return Sensor.find().sort({ sensorId: 1 });
}

async function registrarLecturas(tipos, loteElegido = null, nombreOperador) {
  const alcance = loteElegido ? { codigo: loteElegido } : {};
  const lotesActivos = await Lote.find({ activo: true, ...alcance }).sort({ codigo: 1 });
  if (!lotesActivos.length) return { lecturas: [], muestras: [], alertas: [] };

  const sensoresActivos = await Sensor.find({ activo: true, ...(loteElegido ? { ubicacion: loteElegido } : {}) });
  const sensoresObjetivo = sensoresActivos.filter((s) => tipos.includes(s.tipo));
  if (!sensoresObjetivo.length) return { lecturas: [], muestras: [], alertas: [] };

  const ahora = new Date();
  const lecturasNuevas = await Lectura.create(sensoresObjetivo.map((sensor) => ({
    sensorId: sensor.sensorId,
    tipo: sensor.tipo,
    valor: generarValor(sensor.tipo),
    unidad: UNIDADES[sensor.tipo],
    fecha: ahora
  })));

  const ultimasPorSensor = new Map();
  for (const sensor of sensoresActivos) {
    const ultima = await Lectura.findOne({ sensorId: sensor.sensorId }).sort({ fecha: -1 });
    if (ultima) ultimasPorSensor.set(sensor.sensorId, ultima);
  }

  const muestras = [];
  const alertas = [];

  for (const loteDoc of lotesActivos) {
    const lote = loteDoc.codigo;
    const valorDe = (tipo) => {
      const sensor = sensoresActivos.find((s) => s.ubicacion === lote && s.tipo === tipo);
      return sensor && ultimasPorSensor.has(sensor.sensorId)
        ? ultimasPorSensor.get(sensor.sensorId).valor
        : null;
    };

    const ph = valorDe('pH');
    const temperatura = valorDe('temperatura');
    if (ph === null || temperatura === null) continue;

    const conductividad = valorDe('conductividad') ?? generarValor('conductividad');
    const rcs = valorDe('RCS');
    const ufc = valorDe('UFC');
    const proteina = valorDe('proteina') ?? generarValor('proteina');
    const volumen_litros = VOLUMENES_POR_LOTE[lote] || Math.round(loteDoc.capacidad_litros * 0.5) || 1000;
    const evaluacion = evaluarCalidad(ph, temperatura, rcs, ufc, conductividad, proteina);

    const muestra = await Muestra.create({
      lote,
      ph,
      temperatura,
      conductividad,
      rcs: rcs === null ? 0 : rcs,
      ufc: ufc === null ? 0 : ufc,
      proteina,
      estado: evaluacion.estado,
      precio_litro: evaluacion.precio_litro,
      total_estimado: Math.round(evaluacion.precio_litro * volumen_litros),
      volumen_litros,
      origen: 'sensor_mock',
      registrado_por: loteElegido ? 'operador' : 'sensor_esp8266_mock',
      ...(nombreOperador ? { operador_nombre: nombreOperador } : {}),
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
    const intervalo = setInterval(async () => {
      if (simulacionEnCurso || mongoose.connection.readyState !== 1) return;
      simulacionEnCurso = true;
      try {
        await registrarLecturas(tipos);
      } catch (err) {
        console.error(`Error en simulación ${etiqueta}:`, err.message);
      } finally {
        simulacionEnCurso = false;
      }
    }, periodo);
    intervalosSimulacion.push(intervalo);
  };

  crearIntervalo(TIPOS_TIEMPO_REAL, 'de sensores (10s)', 10000);
  crearIntervalo(TIPOS_LABORATORIO, 'de laboratorio (60s)', 60000);
  console.log('Simulador iniciado: tiempo real cada 10s, laboratorio cada 60s.');
}

function detenerSimulacion() {
  intervalosSimulacion.forEach(clearInterval);
  intervalosSimulacion = [];
  simulacionIniciada = false;
}

// ==========================================
// 5. CONEXIÓN A MONGODB ATLAS
// ==========================================
let mongoServer = null;
let conexionEnCurso = null;

async function asegurarDatosIniciales() {
  await cargarUmbrales();

  if (await Lote.countDocuments() === 0) {
    await Lote.insertMany(LOTES_INICIALES);
  }

  const sensores = await asegurarSensores();

  const base = [
    { lote: 'ESTANQUE-A', ph: 6.78, temperatura: 4.1, conductividad: 4.62, rcs: 120000, ufc: 25000, proteina: 3.44, offsetMin: 30 },
    { lote: 'ESTANQUE-A', ph: 6.72, temperatura: 4.3, conductividad: 4.85, rcs: 95000, ufc: 18000, proteina: 3.38, offsetMin: 25 },
    { lote: 'ESTANQUE-B', ph: 6.55, temperatura: 5.8, conductividad: 5.35, rcs: 150000, ufc: 45000, proteina: 3.18, offsetMin: 20 },
    { lote: 'ESTANQUE-B', ph: 6.24, temperatura: 8.2, conductividad: 6.25, rcs: 210000, ufc: 120000, proteina: 2.95, offsetMin: 15 },
    { lote: 'ESTANQUE-A', ph: 6.92, temperatura: 6.4, conductividad: 5.75, rcs: 90000, ufc: 30000, proteina: 3.31, offsetMin: 5 }
  ];

  if (await Muestra.countDocuments() === 0) {
    const ahora = Date.now();
    for (const item of base) {
      const volumen_litros = VOLUMENES_POR_LOTE[item.lote] || 1000;
      const evaluacion = evaluarCalidad(
        item.ph, item.temperatura, item.rcs, item.ufc, item.conductividad, item.proteina
      );
      const fecha = new Date(ahora - item.offsetMin * 60000);

      const muestra = await Muestra.create({
        lote: item.lote,
        ph: item.ph,
        temperatura: item.temperatura,
        conductividad: item.conductividad,
        rcs: item.rcs,
        ufc: item.ufc,
        proteina: item.proteina,
        estado: evaluacion.estado,
        precio_litro: evaluacion.precio_litro,
        total_estimado: Math.round(evaluacion.precio_litro * volumen_litros),
        volumen_litros,
        origen: 'sensor_mock',
        registrado_por: 'sensor_esp8266_mock',
        fecha
      });

      await crearAlertasParaMuestra(muestra, evaluacion);
    }
  }

  if (await Lectura.countDocuments() === 0) {
    const ahora = new Date();
    const porLote = new Map();
    for (const item of base) {
      if (!porLote.has(item.lote)) porLote.set(item.lote, item);
    }
    await Lectura.create(sensores.map((sensor) => {
      const ref = porLote.get(sensor.ubicacion) || base[0];
      const valores = {
        pH: ref.ph,
        temperatura: ref.temperatura,
        conductividad: ref.conductividad,
        RCS: ref.rcs,
        UFC: ref.ufc,
        proteina: ref.proteina
      };
      return {
        sensorId: sensor.sensorId,
        tipo: sensor.tipo,
        valor: valores[sensor.tipo],
        unidad: UNIDADES[sensor.tipo],
        fecha: ahora
      };
    }));
  }
}

async function conectarDB() {
  if (mongoose.connection.readyState === 1) return;
  if (conexionEnCurso) return conexionEnCurso;

  conexionEnCurso = (async () => {
    if (process.env.MONGODB_URI) {
      await mongoose.connect(process.env.MONGODB_URI, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 8000
      });
      console.log('MongoDB conectado mediante MONGODB_URI.');
    } else if (process.env.VERCEL) {
      throw new Error('Falta la variable de entorno MONGODB_URI en Vercel.');
    } else {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      mongoServer = await MongoMemoryServer.create();
      const uri = mongoServer.getUri();
      await mongoose.connect(uri);
      console.log(`MongoDB en memoria iniciado en ${uri}`);
    }

    await asegurarDatosIniciales();
    if (!process.env.VERCEL) iniciarSimulacion();
  })();

  try {
    await conexionEnCurso;
  } catch (err) {
    conexionEnCurso = null;
    throw err;
  }
}

// ==========================================
// 6. ROLES Y RUTAS API REST
// ==========================================
function normalizarRol(rol) {
  const valor = String(rol || '').trim().toLowerCase();
  return ['administrador', 'administrator'].includes(valor) ? 'admin' : valor;
}

function rolDeSolicitud(req) {
  const body = req.body || {};
  return normalizarRol(
    body.rolSolicitante || body.rol ||
    req.query.rolSolicitante || req.query.rol ||
    req.headers['x-rol']
  );
}

function exigirRol(req, res, esperado) {
  if (rolDeSolicitud(req) === esperado) return true;
  res.status(403).json({ error: `Esta acción solo está disponible para el rol ${esperado}.` });
  return false;
}

app.use('/api', async (req, res, next) => {
  try {
    await conectarDB();
    next();
  } catch (err) {
    next(err);
  }
});

app.get('/api/lotes', async (req, res, next) => {
  try {
    res.json(await Lote.find({ activo: true }).sort({ codigo: 1 }));
  } catch (err) {
    next(err);
  }
});

// Crear nuevo estanque (solo administrador)
app.post('/api/lotes', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;

    const codigoNorm = String(req.body.codigo || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '-');
    const descNorm = String(req.body.descripcion || '').trim();
    const capNum = Number(req.body.capacidad_litros);

    if (!codigoNorm || codigoNorm.length < 2) {
      return res.status(400).json({ error: 'Debes ingresar un código válido para el estanque (ej: ESTANQUE-C).' });
    }
    if (!descNorm) {
      return res.status(400).json({ error: 'Debes ingresar una descripción para el estanque.' });
    }
    if (!Number.isFinite(capNum) || capNum <= 0) {
      return res.status(400).json({ error: 'La capacidad en litros debe ser un número mayor a 0.' });
    }

    const existente = await Lote.findOne({ codigo: codigoNorm });
    if (existente) {
      return res.status(409).json({ error: `Ya existe un estanque con el código ${codigoNorm}.` });
    }

    const nuevoLote = await Lote.create({
      codigo: codigoNorm,
      descripcion: descNorm,
      capacidad_litros: Math.round(capNum),
      activo: true,
      estado: 'APROBADO'
    });

    // Crea automáticamente los 6 sensores simulados para el nuevo estanque
    await asegurarSensores([nuevoLote.codigo]);

    res.status(201).json(nuevoLote);
  } catch (err) {
    next(err);
  }
});

app.get('/api/sensores', async (req, res, next) => {
  try {
    res.json(await Sensor.find().sort({ sensorId: 1 }));
  } catch (err) {
    next(err);
  }
});

app.get('/api/lecturas', async (req, res, next) => {
  try {
    const [sensores, lecturas] = await Promise.all([
      Sensor.find(),
      Lectura.find().sort({ fecha: -1 }).limit(1000)
    ]);
    const sensoresPorId = new Map(sensores.map((s) => [s.sensorId, s]));
    const vistos = new Set();
    const ultimas = [];

    for (const lectura of lecturas) {
      if (vistos.has(lectura.sensorId)) continue;
      vistos.add(lectura.sensorId);
      const sensor = sensoresPorId.get(lectura.sensorId);
      ultimas.push({
        sensorId: lectura.sensorId,
        tipo: lectura.tipo,
        ubicacion: sensor ? sensor.ubicacion : null,
        valor: lectura.valor,
        unidad: lectura.unidad,
        fecha: lectura.fecha
      });
    }

    ultimas.sort((a, b) => a.sensorId.localeCompare(b.sensorId));
    res.json(ultimas);
  } catch (err) {
    next(err);
  }
});

app.get('/api/registros', async (req, res, next) => {
  try {
    const soloPropias = req.query.rol === 'operador';
    const [lecturas, muestras, sensores] = await Promise.all([
      soloPropias ? Promise.resolve([]) : Lectura.find().sort({ fecha: -1 }).limit(500),
      Muestra.find(soloPropias ? { registrado_por: 'operador' } : {}).sort({ fecha: -1 }).limit(500),
      Sensor.find().select('sensorId ubicacion')
    ]);

    const lotePorSensor = new Map(sensores.map((s) => [s.sensorId, s.ubicacion]));
    const registros = [];

    for (const lectura of lecturas) {
      const lote = lotePorSensor.get(lectura.sensorId);
      if (!lote) continue;
      registros.push({
        fecha: lectura.fecha,
        lote,
        tipo: lectura.tipo,
        valor: lectura.valor,
        unidad: lectura.unidad,
        umbral: umbralMedicion(lectura.tipo),
        estado: clasificarMedicion(lectura.tipo, lectura.valor),
        origen: 'sensor',
        registrado_por: 'sensor_esp8266_mock'
      });
    }

    for (const muestra of muestras) {
      for (const [tipo, valor] of Object.entries({
        pH: muestra.ph,
        temperatura: muestra.temperatura,
        conductividad: muestra.conductividad,
        RCS: muestra.rcs,
        UFC: muestra.ufc,
        proteina: muestra.proteina
      })) {
        if (valor === undefined || valor === null) continue;
        registros.push({
          fecha: muestra.fecha,
          lote: muestra.lote,
          tipo,
          valor,
          unidad: UNIDADES[tipo],
          umbral: umbralMedicion(tipo),
          estado: clasificarMedicion(tipo, valor),
          origen: 'manual',
          registrado_por: muestra.registrado_por,
          muestra_id: muestra._id
        });
      }
    }

    registros.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    res.json(registros.slice(0, 500));
  } catch (err) {
    next(err);
  }
});

app.post('/api/muestras/estanque', async (req, res, next) => {
  const { lote } = req.body;
  const nombre = req.body.operador_nombre;
  if (nombre !== undefined && (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 100)) {
    return res.status(400).json({ error: 'El nombre debe tener entre 1 y 100 caracteres.' });
  }
  if (typeof lote !== 'string' || !lote.trim() || lote.length > 100) {
    return res.status(400).json({ error: 'Selecciona un estanque válido.' });
  }
  if (simulacionEnCurso) {
    return res.status(409).json({ error: 'Hay una lectura en curso. Intenta nuevamente en unos segundos.' });
  }
  simulacionEnCurso = true;
  try {
    const estanque = await Lote.findOne({ codigo: lote, activo: true });
    if (!estanque) return res.status(400).json({ error: 'El estanque no está disponible.' });
    const resultado = await registrarLecturas(TIPOS_SENSOR, lote, nombre?.trim());
    if (resultado.muestras.length !== 1) {
      return res.status(409).json({ error: 'No hay sensores activos suficientes para registrar la muestra.' });
    }
    res.status(201).json(resultado.muestras[0]);
  } catch (err) {
    next(err);
  } finally {
    simulacionEnCurso = false;
  }
});

app.post('/api/simular', async (req, res, next) => {
  try {
    const resultado = await registrarLecturas(TIPOS_SENSOR);
    res.status(201).json({
      lecturas: resultado.lecturas.length,
      muestras: resultado.muestras,
      alertas: resultado.alertas
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/muestras', async (req, res, next) => {
  try {
    const filtro = req.query.rol === 'operador' ? { registrado_por: 'operador' } : {};
    const muestras = await Muestra.find(filtro).sort({ fecha: -1 }).limit(100);
    const ids = muestras.map((m) => m._id);
    const alertas = await Alerta.find({
      muestra_id: { $in: ids },
      tipo: { $ne: 'notificacion_admin' }
    }).sort({ fecha: -1 });

    const porMuestra = new Map();
    for (const alerta of alertas) {
      const clave = String(alerta.muestra_id);
      if (!porMuestra.has(clave)) porMuestra.set(clave, []);
      porMuestra.get(clave).push({
        _id: alerta._id,
        parametro: alerta.parametro || 'pH',
        tipo: alerta.tipo,
        mensaje: alerta.mensaje,
        detalle: alerta.detalle,
        severidad: alerta.severidad,
        valor_observado: alerta.valor_observado,
        umbral: alerta.umbral,
        unidad: alerta.unidad
      });
    }

    res.json(muestras.map((m) => ({
      ...m.toObject(),
      alertas: porMuestra.get(String(m._id)) || []
    })));
  } catch (err) {
    next(err);
  }
});

app.get('/api/supervision', async (req, res, next) => {
  try {
    const [limites, muestras, revisiones] = await Promise.all([
      obtenerLimites(),
      Muestra.find({ registrado_por: 'operador' }).sort({ fecha: -1 }).limit(100).lean(),
      Revision.find().sort({ fecha: -1, _id: -1 }).limit(200).lean()
    ]);
    res.json({
      limites,
      muestras: muestras.map(m => ({
        ...m, valor_ph: m.ph, incidencias: incidenciasMuestra(m, limites),
        decision: revisiones.find(r => String(r.muestra_id) === String(m._id))?.accion || 'pendiente'
      })),
      revisiones
    });
  } catch (err) { next(err); }
});

app.put('/api/supervision/limites', async (req, res, next) => {
  const limites = {};
  for (const key of Object.keys(limitesIniciales)) {
    const valor = req.body[key];
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) {
      return res.status(400).json({ error: 'Todos los umbrales deben ser números positivos o cero.' });
    }
    limites[key] = valor;
  }
  if (limites.phMin >= limites.phMax || limites.phMax > 14 ||
      limites.temperaturaMax > 100 || limites.rcsMax > 100000000 || limites.ufcMax > 100000000) {
    return res.status(400).json({ error: 'Revisa los límites: pH entre 0 y 14 con mínimo menor al máximo; temperatura hasta 100 °C y recuentos hasta 100 millones.' });
  }
  try {
    await ConfiguracionAlertas.findOneAndUpdate({ clave: 'supervisor' },
      { $set: { ...limites, actualizado: new Date() } }, { upsert: true, runValidators: true });
    res.json(limites);
  } catch (err) { next(err); }
});

app.post('/api/supervision/revisiones', async (req, res, next) => {
  const { muestra_id, accion, motivo, supervisor, confirmar } = req.body;
  if (!mongoose.Types.ObjectId.isValid(muestra_id) || !['supervisar', 'cancelar', 'liberar'].includes(accion) ||
      typeof motivo !== 'string' || motivo.trim().length < 3 || motivo.length > 1000 ||
      typeof supervisor !== 'string' || !supervisor.trim() || supervisor.length > 100) {
    return res.status(400).json({ error: 'Selecciona una muestra, una acción, tu nombre y un motivo de 3 a 1000 caracteres.' });
  }
  if (accion === 'cancelar' && confirmar !== true) return res.status(400).json({ error: 'Confirma la cancelación de la muestra seleccionada.' });
  try {
    const muestra = await Muestra.findOne({ _id: muestra_id, registrado_por: 'operador' });
    if (!muestra) return res.status(404).json({ error: 'La muestra del operador ya no está disponible.' });
    const limites = await obtenerLimites();
    if (accion === 'liberar' && incidenciasMuestra(muestra, limites).length) {
      return res.status(409).json({ error: 'No se puede liberar una muestra fuera de los umbrales actuales. Registra una supervisión o una cancelación.' });
    }
    const revision = await Revision.create({
      muestra_id, lote: muestra.lote, accion, motivo: motivo.trim(), supervisor: supervisor.trim(),
      captura: { ph: muestra.ph, temperatura: muestra.temperatura, rcs: muestra.rcs, ufc: muestra.ufc, fecha: muestra.fecha },
      limites: Object.fromEntries(Object.keys(limitesIniciales).map(k => [k, limites[k]]))
    });
    res.status(201).json(revision);
  } catch (err) { next(err); }
});

app.get('/api/alertas', async (req, res, next) => {
  try {
    const alertas = await Alerta.find().sort({ fecha: -1 }).limit(10);
    res.json(alertas);
  } catch (err) {
    next(err);
  }
});

app.get('/api/alertas/supervisor', async (req, res, next) => {
  try {
    const alertas = await Alerta.find({ destinatario: 'SUPERVISOR', enviada_al_admin: false })
      .sort({ fecha: -1 }).limit(50);
    res.json(alertas);
  } catch (err) {
    next(err);
  }
});

app.get('/api/alertas/admin', async (req, res, next) => {
  try {
    const alertas = await Alerta.find({ destinatario: 'ADMIN', enviada_al_admin: true, resuelta: false })
      .sort({ fecha: -1 }).limit(50);
    res.json(alertas);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/lotes/:id/separar', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'operador')) return;

    const { id } = req.params;
    const filtro = mongoose.Types.ObjectId.isValid(id) ? { _id: id } : { codigo: id };
    const lote = await Lote.findOne(filtro);
    if (!lote) return res.status(404).json({ error: 'Lote no encontrado.' });

    const muestraPropia = await Muestra.exists({ lote: lote.codigo, registrado_por: 'operador' });
    if (!muestraPropia) {
      return res.status(403).json({ error: 'Solo puedes separar un lote del que registraste una muestra.' });
    }

    lote.estado = 'RECHAZADO';
    await lote.save();
    await Muestra.updateMany({ lote: lote.codigo }, { $set: { estado_lote: 'RECHAZADO' } });

    const filtroGrave = {
      lote: lote.codigo,
      tipo: { $ne: 'notificacion_admin' },
      severidad: { $in: ['critica', 'alta'] }
    };
    const alertaGrave = await Alerta.findOne({ ...filtroGrave, registrado_por: 'operador' }).sort({ fecha: -1 })
      || await Alerta.findOne(filtroGrave).sort({ fecha: -1 });
    const muestraCritica = alertaGrave ? await Muestra.findById(alertaGrave.muestra_id) : null;
    if (muestraCritica) {
      const motivo = alertaGrave.parametro === 'pH'
        ? `pH crítico (${Number(muestraCritica.ph).toFixed(2)})`
        : `${alertaGrave.mensaje} (${alertaGrave.detalle})`;
      await Alerta.updateOne(
        { muestra_id: muestraCritica._id, tipo: 'notificacion_admin', destinatario: 'ADMIN' },
        {
          $setOnInsert: {
            muestra_id: muestraCritica._id,
            lote: lote.codigo,
            tipo: 'notificacion_admin',
            mensaje: `Lote ${lote.codigo} rechazado por ${motivo}.`,
            detalle: alertaGrave.detalle
              ? `${alertaGrave.detalle} en ${lote.codigo}.`
              : `Temperatura: ${Number(muestraCritica.temperatura).toFixed(1)} °C.`,
            severidad: 'critica',
            destinatario: 'ADMIN',
            enviada_al_admin: false,
            resuelta: false,
            registrado_por: muestraCritica.registrado_por,
            valor_ph: muestraCritica.ph,
            temperatura: muestraCritica.temperatura,
            fecha: new Date()
          }
        },
        { upsert: true }
      );
    }

    res.json(lote);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/alertas/:id/enviar', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'supervisor')) return;

    const alerta = await Alerta.findById(req.params.id);
    if (!alerta) return res.status(404).json({ error: 'Alerta no encontrada.' });

    const nombreSupervisor = String(req.body.nombre || 'María');
    await Alerta.updateMany(
      { muestra_id: alerta.muestra_id },
      { $set: { enviada_al_admin: true, enviada_por: nombreSupervisor } }
    );

    let notificacion = await Alerta.findOne({ muestra_id: alerta.muestra_id, destinatario: 'ADMIN' });
    if (!notificacion) {
      notificacion = await Alerta.create({
        muestra_id: alerta.muestra_id,
        lote: alerta.lote,
        tipo: 'notificacion_admin',
        mensaje: `Alerta enviada por el supervisor: ${alerta.mensaje}`,
        detalle: alerta.detalle,
        severidad: alerta.severidad,
        destinatario: 'ADMIN',
        enviada_al_admin: true,
        enviada_por: nombreSupervisor,
        resuelta: false,
        registrado_por: alerta.registrado_por,
        valor_ph: alerta.valor_ph,
        temperatura: alerta.temperatura
      });
    } else {
      notificacion.enviada_al_admin = true;
      notificacion.enviada_por = nombreSupervisor;
      await notificacion.save();
    }

    res.json(await Alerta.findById(alerta._id));
  } catch (err) {
    next(err);
  }
});

app.patch('/api/alertas/:id/resolver', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;

    const { accion } = req.body;
    if (!ACCIONES_ALERTA.includes(accion)) {
      return res.status(400).json({ error: `Acción no válida. Usa ${ACCIONES_ALERTA.join(', ')}.` });
    }

    const alerta = await Alerta.findById(req.params.id);
    if (!alerta) return res.status(404).json({ error: 'Alerta no encontrada.' });

    alerta.resuelta = true;
    alerta.accion = accion;
    await alerta.save();

    if (accion === 'RECHAZAR_LOTE' && alerta.lote) {
      await Lote.updateMany({ codigo: alerta.lote }, { $set: { estado: 'RECHAZADO' } });
      await Muestra.updateMany({ lote: alerta.lote }, { $set: { estado_lote: 'RECHAZADO' } });
    }

    res.json(alerta);
  } catch (err) {
    next(err);
  }
});

app.get('/api/config', async (req, res, next) => {
  try {
    const doc = await Config.findOne({ clave: 'umbrales' }).lean();
    const valores = doc
      ? {
          phCritico: doc.phCritico,
          phMastitis: doc.phMastitis,
          rcs: doc.rcs,
          ufc: doc.ufc,
          temperatura: doc.temperatura,
          conductividad: doc.conductividad ?? UMBRALES.conductividad,
          proteina: doc.proteina ?? UMBRALES.proteina
        }
      : UMBRALES;
    res.json(valores);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/config', async (req, res, next) => {
  try {
    if (!exigirRol(req, res, 'admin')) return;

    const actualizacion = {};
    for (const campo of ['phCritico', 'phMastitis', 'rcs', 'ufc', 'temperatura', 'conductividad', 'proteina']) {
      if (req.body[campo] === undefined) continue;
      const valor = Number(req.body[campo]);
      if (!Number.isFinite(valor) || valor < 0) {
        return res.status(400).json({ error: `${campo} debe ser un número mayor o igual a 0.` });
      }
      actualizacion[campo] = valor;
    }

    const proximo = { ...UMBRALES, ...actualizacion };
    if (proximo.phCritico >= proximo.phMastitis || proximo.phMastitis > 14) {
      return res.status(400).json({ error: 'El pH crítico debe ser menor que el pH de mastitis (máximo 14).' });
    }

    Object.assign(UMBRALES, proximo);
    await Config.updateOne(
      { clave: 'umbrales' },
      {
        $set: {
          phCritico: proximo.phCritico,
          phMastitis: proximo.phMastitis,
          rcs: proximo.rcs,
          ufc: proximo.ufc,
          temperatura: proximo.temperatura,
          conductividad: proximo.conductividad,
          proteina: proximo.proteina
        }
      },
      { upsert: true }
    );
    res.json(UMBRALES);
  } catch (err) {
    next(err);
  }
});

app.get('/api/usuarios', (req, res) => res.json(USUARIOS_DEMO));

app.patch('/api/usuarios/:id', (req, res) => {
  if (!exigirRol(req, res, 'admin')) return;

  const usuario = USUARIOS_DEMO.find((u) => u.id === req.params.id);
  if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado.' });

  const nuevoRol = normalizarRol(req.body.rol);
  if (!['operador', 'supervisor', 'admin'].includes(nuevoRol)) {
    return res.status(400).json({ error: 'Rol no válido.' });
  }

  usuario.rol = nuevoRol;
  res.json(usuario);
});

app.post('/api/muestras', async (req, res, next) => {
  try {
    const {
      lote = 'ESTANQUE-A',
      valor_ph,
      ph,
      temperatura,
      conductividad,
      rcs,
      ufc,
      proteina,
      volumen_litros,
      registrado_por = 'operador',
      incidencia = ''
    } = req.body;

    const loteDoc = await Lote.findOne({ codigo: lote, activo: true });
    if (!loteDoc) {
      return res.status(400).json({ error: 'Lote o estanque no válido.' });
    }

    const phNum = Number(ph === undefined ? valor_ph : ph);
    const tempNum = Number(temperatura);
    const volNum = Number(volumen_litros ?? VOLUMENES_POR_LOTE[lote] ?? loteDoc.capacidad_litros ?? 1000);
    const condNum = conductividad === undefined || conductividad === '' ? generarValor('conductividad') : Number(conductividad);
    const rcsNum = rcs === undefined || rcs === '' ? generarValor('RCS') : Number(rcs);
    const ufcNum = ufc === undefined || ufc === '' ? generarValor('UFC') : Number(ufc);
    const protNum = proteina === undefined || proteina === '' ? generarValor('proteina') : Number(proteina);

    if (!Number.isFinite(phNum) || phNum < 0 || phNum > 14) {
      return res.status(400).json({ error: 'El pH debe ser un número entre 0 y 14.' });
    }
    if (!Number.isFinite(tempNum)) {
      return res.status(400).json({ error: 'La temperatura debe ser un valor numérico.' });
    }
    if (!Number.isFinite(volNum) || volNum <= 0) {
      return res.status(400).json({ error: 'El volumen debe ser mayor a 0.' });
    }
    if (!Number.isFinite(rcsNum) || rcsNum < 0 || !Number.isFinite(ufcNum) || ufcNum < 0) {
      return res.status(400).json({ error: 'RCS y UFC deben ser números mayores o iguales a 0.' });
    }
    if (!Number.isFinite(condNum) || condNum < 0 || !Number.isFinite(protNum) || protNum < 0) {
      return res.status(400).json({ error: 'Conductividad y proteína deben ser números mayores o iguales a 0.' });
    }

    const evaluacion = evaluarCalidad(phNum, tempNum, rcsNum, ufcNum, condNum, protNum);
    const ahora = new Date();
    const muestra = await Muestra.create({
      lote: loteDoc.codigo,
      ph: +phNum.toFixed(2),
      temperatura: +tempNum.toFixed(1),
      conductividad: +condNum.toFixed(2),
      rcs: rcsNum,
      ufc: ufcNum,
      proteina: +protNum.toFixed(2),
      estado: evaluacion.estado,
      precio_litro: evaluacion.precio_litro,
      total_estimado: Math.round(evaluacion.precio_litro * volNum),
      volumen_litros: volNum,
      incidencia: String(incidencia || '').trim(),
      estado_lote: 'APROBADO',
      origen: 'manual',
      registrado_por,
      fecha: ahora
    });

    const alertasCreadas = await crearAlertasParaMuestra(muestra, evaluacion);

    res.status(201).json({ ...muestra.toObject(), alertas: alertasCreadas });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/muestras', async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Debes enviar un arreglo de IDs.' });
    }
    const idsValidos = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
    await Muestra.deleteMany({ _id: { $in: idsValidos } });
    await Alerta.deleteMany({ muestra_id: { $in: idsValidos } });
    res.json({ eliminados: idsValidos.length });
  } catch (err) {
    next(err);
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use((err, req, res, next) => {
  console.error(err);
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: err.message || 'Error interno del servidor.' });
});

// ==========================================
// 7. ARRANQUE
// ==========================================
if (require.main === module) {
  conectarDB()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Prototipo Fundo San Carlos activo en http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Error al iniciar el servidor:', err);
      process.exit(1);
    });

  process.on('SIGINT', async () => {
    detenerSimulacion();
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
    process.exit(0);
  });
}

module.exports = app;
module.exports.evaluarCalidad = evaluarCalidad;
module.exports.iniciarSimulacion = iniciarSimulacion;
module.exports.detenerSimulacion = detenerSimulacion;
module.exports.conectarDB = conectarDB;