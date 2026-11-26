const express = require('express');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());

// ==========================================
// 1. MOCK DE COLECCIONES MONGODB EN MEMORIA
// ==========================================
const generarObjectId = () => crypto.randomBytes(12).toString('hex');

const dbMock = {
  muestras: [],
  alertas: []
};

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

function insertarMuestra(datos) {
  const evaluacion = evaluarCalidad(datos.valor_ph, datos.volumen_litros);
  const doc = {
    _id: generarObjectId(),
    lote: datos.lote || 'ESTANQUE-A',
    valor_ph: datos.valor_ph,
    temperatura: datos.temperatura,
    volumen_litros: datos.volumen_litros,
    origen: datos.origen || 'manual',
    registrado_por: datos.registrado_por || 'operador',
    fecha: datos.fecha || new Date(),
    ...evaluacion
  };

  dbMock.muestras.unshift(doc);

  if (doc.valor_ph < 6.5) {
    dbMock.alertas.unshift({
      _id: generarObjectId(),
      muestra_id: doc._id,
      lote: doc.lote,
      valor_observado: doc.valor_ph,
      umbral: 6.5,
      mensaje: `Acidez crítica en ${doc.lote}: pH ${doc.valor_ph} (< 6.5). Lote valorizado en $0.`,
      fecha: doc.fecha
    });
  }

  return doc;
}

// Precarga inicial
function asegurarDatosIniciales() {
  if (dbMock.muestras.length > 0) return;
  const ahora = Date.now();
  const base = [
    { lote: 'ESTANQUE-A', valor_ph: 6.78, temperatura: 4.1, volumen_litros: 1000, offsetMin: 30 },
    { lote: 'ESTANQUE-A', valor_ph: 6.72, temperatura: 4.3, volumen_litros: 1000, offsetMin: 25 },
    { lote: 'ESTANQUE-B', valor_ph: 6.55, temperatura: 5.8, volumen_litros: 750, offsetMin: 20 },
    { lote: 'ESTANQUE-B', valor_ph: 6.24, temperatura: 8.2, volumen_litros: 500, offsetMin: 15 },
    { lote: 'CAMION-01', valor_ph: 6.84, temperatura: 3.8, volumen_litros: 1200, offsetMin: 10 },
    { lote: 'ESTANQUE-A', valor_ph: 6.81, temperatura: 4.0, volumen_litros: 1000, offsetMin: 5 }
  ];

  base.forEach((m) => {
    insertarMuestra({
      ...m,
      origen: 'sensor_mock',
      registrado_por: 'sensor_esp8266_mock',
      fecha: new Date(ahora - m.offsetMin * 60000)
    });
  });
}

function generarDatosSimulados() {
  const lotes = ['ESTANQUE-A', 'ESTANQUE-B', 'CAMION-01'];
  const volumenes = [500, 750, 1000, 1200, 1500];
  const r = Math.random();

  let valor_ph, temperatura;
  if (r < 0.55) {
    valor_ph = +(6.65 + Math.random() * 0.27).toFixed(2);
    temperatura = +(3.2 + Math.random() * 2.0).toFixed(1);
  } else if (r < 0.78) {
    valor_ph = +(6.50 + Math.random() * 0.10).toFixed(2);
    temperatura = +(5.2 + Math.random() * 1.8).toFixed(1);
  } else {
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

// ==========================================
// 2. RUTAS API REST (SIN JWT)
// ==========================================
app.get('/api/muestras', (req, res) => {
  asegurarDatosIniciales();
  const { rol } = req.query;
  const lista = rol === 'operador'
    ? dbMock.muestras.filter((m) => m.registrado_por === 'operador')
    : dbMock.muestras;
  res.json(lista.slice(0, 100));
});

app.post('/api/muestras', (req, res) => {
  asegurarDatosIniciales();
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

  const creada = insertarMuestra({
    lote: lote || 'ESTANQUE-A',
    valor_ph: +phNum.toFixed(2),
    temperatura: +tempNum.toFixed(1),
    volumen_litros: volNum,
    origen: 'manual',
    registrado_por: registrado_por || 'operador'
  });

  res.status(201).json(creada);
});

app.post('/api/simular', (req, res) => {
  asegurarDatosIniciales();
  const creada = insertarMuestra(generarDatosSimulados());
  res.status(201).json(creada);
});

app.delete('/api/muestras', (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'Debes enviar un arreglo de IDs.' });
  }
  dbMock.muestras = dbMock.muestras.filter((m) => !ids.includes(m._id));
  dbMock.alertas = dbMock.alertas.filter((a) => !ids.includes(a.muestra_id));
  res.json({ eliminados: ids.length });
});

app.get('/api/alertas', (req, res) => {
  asegurarDatosIniciales();
  res.json(dbMock.alertas.slice(0, 10));
});

module.exports = app;