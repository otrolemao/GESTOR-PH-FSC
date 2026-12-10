// scripts/sensor_simulator.js
// Fuente externa de lecturas de sensores.
// Se conecta a la misma MongoDB que el backend (MONGODB_URI) y, cada
// SENSOR_INTERVALO_MS (default 10000), inserta una Lectura por sensor
// activo en la colección Lectura (lecturas).

require('dotenv').config();

const mongoose = require('mongoose');

// Esquemas locales (idénticos a los del backend) para no arrancar el backend.
const loteSchema = new mongoose.Schema({
  codigo: { type: String, required: true, unique: true },
  descripcion: { type: String },
  capacidad_litros: { type: Number, required: true, min: 1 },
  activo: { type: Boolean, default: true }
});
const sensorSchema = new mongoose.Schema({
  sensorId: { type: String, required: true, unique: true },
  tipo: { type: String, required: true },
  ubicacion: { type: String, required: true },
  activo: { type: Boolean, default: true }
});
const lecturaSchema = new mongoose.Schema({
  sensorId: { type: String, required: true, index: true },
  tipo: { type: String, required: true },
  valor: { type: Number, required: true },
  unidad: { type: String, default: '' },
  fecha: { type: Date, default: Date.now, index: true }
});
const Lote = mongoose.models.Lote || mongoose.model('Lote', loteSchema);
const Sensor = mongoose.models.Sensor || mongoose.model('Sensor', sensorSchema);
const Lectura = mongoose.models.Lectura || mongoose.model('Lectura', lecturaSchema);

const TIPOS_SENSOR = ['pH', 'temperatura', 'conductividad', 'grasa'];
const UNIDADES = { pH: '', temperatura: '°C', conductividad: 'mS/cm', grasa: '%' };
const INTERVALO_MS = Number(process.env.SENSOR_INTERVALO_MS) || 10000;

// Misma lógica de generación que el simulador interno (movida aquí)
function generarValor(tipo) {
  const r = Math.random();
  if (tipo === 'pH') return r < 0.55 ? +(6.65 + Math.random() * 0.27).toFixed(2) : r < 0.78 ? +(6.50 + Math.random() * 0.10).toFixed(2) : +(5.95 + Math.random() * 0.50).toFixed(2);
  if (tipo === 'temperatura') return r < 0.55 ? +(3.2 + Math.random() * 2.0).toFixed(1) : r < 0.78 ? +(5.2 + Math.random() * 1.8).toFixed(1) : +(7.0 + Math.random() * 3.5).toFixed(1);
  if (tipo === 'conductividad') return r < 0.8 ? +(4.3 + Math.random() * 0.9).toFixed(2) : +(5.6 + Math.random() * 1.2).toFixed(2);
  if (tipo === 'grasa') return r < 0.8 ? +(3.45 + Math.random() * 0.55).toFixed(2) : +(2.95 + Math.random() * 0.30).toFixed(2);
  throw new Error(`Tipo desconocido: ${tipo}`);
}

// Asegura los sensores (mismo patrón que el backend)
async function asegurarSensores() {
  const codigos = (await Lote.find({ activo: true }).select('codigo')).map((l) => l.codigo);
  const operaciones = [];
  for (const lote of codigos) {
    for (const tipo of TIPOS_SENSOR) {
      operaciones.push({ updateOne: { filter: { sensorId: `${tipo.toUpperCase()}-${lote}` }, update: { $setOnInsert: { sensorId: `${tipo.toUpperCase()}-${lote}`, tipo, ubicacion: lote, activo: true } }, upsert: true } });
    }
  }
  if (operaciones.length) await Sensor.bulkWrite(operaciones);
  return Sensor.find({ activo: true });
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('Falta MONGODB_URI en el entorno o en .env'); process.exit(1); }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  await asegurarSensores();
  console.log(`[sensor_simulator] iniciado (intervalo ${INTERVALO_MS}ms)`);
  setInterval(async () => {
    try {
      const sensores = await Sensor.find({ activo: true });
      if (!sensores.length) return;
      const ahora = new Date();
      await Lectura.create(sensores.map((sensor) => ({ sensorId: sensor.sensorId, tipo: sensor.tipo, valor: generarValor(sensor.tipo), unidad: UNIDADES[sensor.tipo], fecha: ahora })));
      console.log(`[sensor_simulator] ${sensores.length} lecturas insertadas`);
    } catch (err) { console.error('[sensor_simulator] error al insertar lecturas:', err.message); }
  }, INTERVALO_MS);
  console.log('[sensor_simulator] presiona Ctrl+C para detener');
}

main().catch((err) => { console.error(err); process.exit(1); });
