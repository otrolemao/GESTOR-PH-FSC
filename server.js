const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 1. MODELOS DE MONGODB (Mongoose)
// ==========================================
const muestraSchema = new mongoose.Schema({
  lote: { type: String, required: true, default: 'ESTANQUE-A' },
  valor_ph: { type: Number, required: true, min: 0, max: 14 },
  temperatura: { type: Number, required: true },
  volumen_litros: { type: Number, required: true, min: 1 },
  estado: { type: String, required: true },
  precio_litro: { type: Number, required: true },
  total_estimado: { type: Number, required: true },
  origen: { type: String, enum: ['manual', 'sensor_mock'], default: 'manual' },
  registrado_por: { type: String, default: 'operador' },
  fecha: { type: Date, default: Date.now }
});

const alertaSchema = new mongoose.Schema({
  muestra_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Muestra', required: true },
  lote: { type: String, required: true },
  valor_observado: { type: Number, required: true },
  umbral: { type: Number, default: 6.5 },
  mensaje: { type: String, required: true },
  fecha: { type: Date, default: Date.now }
});

const Muestra = mongoose.model('Muestra', muestraSchema);
const Alerta = mongoose.model('Alerta', alertaSchema);

// ==========================================
// 2. LÓGICA DE NEGOCIO Y SIMULADOR
// ==========================================
function evaluarCalidad(ph, volumen) {
  let estado = 'ÓPTIMO';
  let precio_litro = 450;

  if (ph < 6.5) {
    estado = 'CRÍTICO (CORTADA)';
    precio_litro = 0;
  } else if (ph <= 6.6) {
    estado = 'ATENCIÓN';
    precio_litro = 400;
  }

  return {
    estado,
    precio_litro,
    total_estimado: Math.round(precio_litro * volumen)
  };
}

function generarDatosSimulados() {
  const lotes = ['ESTANQUE-A', 'ESTANQUE-B', 'CAMION-01'];
  const volumenes = [500, 750, 1000, 1200, 1500];
  const r = Math.random();

  let valor_ph;
  let temperatura;

  if (r < 0.55) {
    // 55% Leche óptima (6.65 - 6.92)
    valor_ph = +(6.65 + Math.random() * 0.27).toFixed(2);
    temperatura = +(3.2 + Math.random() * 2.0).toFixed(1);
  } else if (r < 0.78) {
    // 23% Rango atención (6.50 - 6.60)
    valor_ph = +(6.50 + Math.random() * 0.10).toFixed(2);
    temperatura = +(5.2 + Math.random() * 1.8).toFixed(1);
  } else {
    // 22% Leche ácida/crítica (5.95 - 6.45)
    valor_ph = +(5.95 + Math.random() * 0.50).toFixed(2);
    temperatura = +(7.0 + Math.random() * 3.5).toFixed(1);
  }

  return {
    lote: lotes[Math.floor(Math.random() * lotes.length)],
    valor_ph,
    temperatura,
    volumen_litros: volumenes[Math.floor(Math.random() * volumenes.length)],
    origen: 'sensor_mock',
    registrado_por: 'sensor_esp8266_mock'
  };
}

async function guardarMuestraYAlerta(datos) {
  const evaluacion = evaluarCalidad(datos.valor_ph, datos.volumen_litros);

  const nuevaMuestra = await Muestra.create({
    ...datos,
    ...evaluacion
  });

  if (nuevaMuestra.valor_ph < 6.5) {
    await Alerta.create({
      muestra_id: nuevaMuestra._id,
      lote: nuevaMuestra.lote,
      valor_observado: nuevaMuestra.valor_ph,
      umbral: 6.5,
      mensaje: `Acidez crítica en ${nuevaMuestra.lote}: pH ${nuevaMuestra.valor_ph} (< 6.5). Lote valorizado en $0.`,
      fecha: nuevaMuestra.fecha
    });
  }

  return nuevaMuestra;
}

// Precarga inicial en MongoDB Mock para tener historial al arrancar
async function poblarDatosIniciales() {
  const ahora = Date.now();
  const muestrasBase = [
    { lote: 'ESTANQUE-A', valor_ph: 6.78, temperatura: 4.1, volumen_litros: 1000, offsetMin: 30 },
    { lote: 'ESTANQUE-A', valor_ph: 6.72, temperatura: 4.3, volumen_litros: 1000, offsetMin: 25 },
    { lote: 'ESTANQUE-B', valor_ph: 6.55, temperatura: 5.8, volumen_litros: 750, offsetMin: 20 },
    { lote: 'ESTANQUE-B', valor_ph: 6.24, temperatura: 8.2, volumen_litros: 500, offsetMin: 15 },
    { lote: 'CAMION-01', valor_ph: 6.84, temperatura: 3.8, volumen_litros: 1200, offsetMin: 10 },
    { lote: 'ESTANQUE-A', valor_ph: 6.81, temperatura: 4.0, volumen_litros: 1000, offsetMin: 5 }
  ];

  for (const m of muestrasBase) {
    await guardarMuestraYAlerta({
      lote: m.lote,
      valor_ph: m.valor_ph,
      temperatura: m.temperatura,
      volumen_litros: m.volumen_litros,
      origen: 'sensor_mock',
      registrado_por: 'sensor_esp8266_mock',
      fecha: new Date(ahora - m.offsetMin * 60000)
    });
  }
}

// ==========================================
// 3. RUTAS API REST (SIN JWT)
// ==========================================

// Listar muestras (opcionalmente filtradas por rol=operador)
app.get('/api/muestras', async (req, res) => {
  try {
    const { rol } = req.query;
    const filtro = rol === 'operador' ? { registrado_por: 'operador' } : {};
    const muestras = await Muestra.find(filtro).sort({ fecha: -1 }).limit(100);
    res.json(muestras);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar muestras en MongoDB' });
  }
});

// Registrar muestra manual
app.post('/api/muestras', async (req, res) => {
  try {
    const { lote, valor_ph, temperatura, volumen_litros, registrado_por } = req.body;

    const phNum = Number(valor_ph);
    const tempNum = Number(temperatura);
    const volNum = Number(volumen_litros);

    if (isNaN(phNum) || phNum < 0 || phNum > 14) {
      return res.status(400).json({ error: 'El pH debe ser un número entre 0 y 14.' });
    }
    if (isNaN(volNum) || volNum <= 0) {
      return res.status(400).json({ error: 'El volumen debe ser mayor a 0.' });
    }
    if (isNaN(tempNum)) {
      return res.status(400).json({ error: 'La temperatura debe ser un valor numérico.' });
    }

    const creada = await guardarMuestraYAlerta({
      lote: lote || 'ESTANQUE-A',
      valor_ph: +phNum.toFixed(2),
      temperatura: +tempNum.toFixed(1),
      volumen_litros: volNum,
      origen: 'manual',
      registrado_por: registrado_por || 'operador'
    });

    res.status(201).json(creada);
  } catch (err) {
    res.status(500).json({ error: 'Error al guardar la muestra.' });
  }
});

// Simular una lectura distinta del sensor de calidad
app.post('/api/simular', async (req, res) => {
  try {
    const datos = generarDatosSimulados();
    const creada = await guardarMuestraYAlerta(datos);
    res.status(201).json(creada);
  } catch (err) {
    res.status(500).json({ error: 'Error al simular lectura.' });
  }
});

// Eliminar muestras por IDs
app.delete('/api/muestras', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Debes enviar un arreglo de IDs.' });
    }
    await Muestra.deleteMany({ _id: { $in: ids } });
    await Alerta.deleteMany({ muestra_id: { $in: ids } });
    res.json({ eliminados: ids.length });
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar muestras.' });
  }
});

// Obtener alertas críticas recientes
app.get('/api/alertas', async (req, res) => {
  try {
    const alertas = await Alerta.find().sort({ fecha: -1 }).limit(10);
    res.json(alertas);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar alertas.' });
  }
});

// ==========================================
// 4. INICIO CON MONGODB MEMORY SERVER (MOCK)
// ==========================================
let mongoServer;

async function iniciar() {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();

  await mongoose.connect(uri);
  console.log(`MongoDB Mock iniciado en memoria: ${uri}`);

  await poblarDatosIniciales();
  console.log('Colecciones pobladas con lecturas iniciales simuladas.');

  app.listen(PORT, () => {
    console.log(`Prototipo Fundo San Carlos activo en http://localhost:${PORT}`);
  });
}

process.on('SIGINT', async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  process.exit(0);
});

iniciar().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});