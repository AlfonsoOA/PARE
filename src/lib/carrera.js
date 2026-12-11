// Carreras (entrenamiento híbrido): se apuntan cuando se hacen, con los datos del reloj a mano si se quiere.
// Se guardan en app.datos.sesiones con tipo 'carrera' (ejercicios: []), así cuentan en el historial y la adherencia.
// PARE calcula el gasto con el Compendio de Actividades Físicas (MET según la velocidad) y avisa del choque con
// los días de pierna; las sesiones de gimnasio hechas tras una carrera dura se marcan para no leerlas como bajón.
import { app, hoyISO, uuid } from './estado.svelte.js';
import { ej } from './catalogo.js';

export const TIPOS_CARRERA = [
  { id: 'rodaje', n: 'Rodaje continuo', d: 'A ritmo cómodo, se puede hablar' },
  { id: 'progresivo', n: 'Progresivo', d: 'De menos a más ritmo' },
  { id: 'fartlek', n: 'Fartlek', d: 'Cambios de ritmo libres (p. ej. 1 min rápido, 2 suave)' },
  { id: 'series', n: 'Series', d: 'Repeticiones rápidas con descanso (p. ej. 6 × 800 m)' },
  { id: 'cuestas', n: 'Cuestas', d: 'Repeticiones cuesta arriba' },
  { id: 'tirada', n: 'Tirada larga', d: 'La carrera más larga de la semana, suave' },
];
export const nombreTipo = (id) => (id === 'senderismo' ? 'Senderismo' : TIPOS_CARRERA.find((t) => t.id === id)?.n ?? 'Carrera');
export const esSenderismo = (c) => c.subtipo === 'senderismo';

/** «5:16» o «5.3» → minutos por km (5,27). */
export function leerRitmo(t) {
  const s = String(t ?? '').trim().replace(',', '.');
  if (!s) return null;
  const m = s.match(/^(\d+):(\d{1,2})$/);
  const v = m ? +m[1] + +m[2] / 60 : +s;
  return v > 0 && v < 60 ? v : null;
}
/** Parciales por km («5:30 5:20 5:10» o separados por comas) → minutos por km de cada uno. */
export const leerParciales = (t) => String(t ?? '').split(/[\s,;]+/).map(leerRitmo).filter((x) => x != null);
/** Con dos de los tres (minutos, km, ritmo) se calcula el tercero. */
export function completarTiempos(min, km, r) {
  min = +min || 0; km = +km || 0; r = leerRitmo(r);
  if (min > 0 && km > 0) return { min, km, ritmo: min / km };
  if (min > 0 && r) return { min, km: Math.round((min / r) * 100) / 100, ritmo: r };
  if (km > 0 && r) return { min: Math.round(km * r * 10) / 10, km, ritmo: r };
  return { min, km, ritmo: null };
}

// Compendio de Actividades Físicas (Herrmann et al., 2024), correr en llano: km/h → MET
const MET_VEL = [[6.4, 6.0], [8.0, 8.3], [8.4, 9.0], [9.7, 9.8], [10.8, 10.5], [11.3, 11.0], [12.1, 11.5], [12.9, 11.8], [13.8, 12.3], [14.5, 12.8], [16.1, 14.5], [17.7, 16.0], [19.3, 19.0], [20.9, 19.8], [22.5, 23.0]];
// Andar (Compendio): km/h → MET; en senderismo se multiplica por 1,2 por el terreno, y el desnivel se suma aparte
const MET_ANDAR = [[3.2, 2.8], [4.0, 3.0], [4.8, 3.5], [5.6, 4.3], [6.4, 5.0], [7.2, 7.0]];
function metAndar(kmh) {
  if (kmh <= MET_ANDAR[0][0]) return MET_ANDAR[0][1];
  for (let i = 1; i < MET_ANDAR.length; i++) {
    const [v1, m1] = MET_ANDAR[i - 1], [v2, m2] = MET_ANDAR[i];
    if (kmh <= v2) return m1 + (m2 - m1) * (kmh - v1) / (v2 - v1);
  }
  return MET_ANDAR.at(-1)[1];
}
function metPorVelocidad(kmh) {
  if (kmh <= MET_VEL[0][0]) return Math.max(3.5, MET_VEL[0][1] * kmh / MET_VEL[0][0]); // trote muy lento o andar
  for (let i = 1; i < MET_VEL.length; i++) {
    const [v1, m1] = MET_VEL[i - 1], [v2, m2] = MET_VEL[i];
    if (kmh <= v2) return m1 + (m2 - m1) * (kmh - v1) / (v2 - v1);
  }
  return MET_VEL.at(-1)[1];
}
// sin distancia (series en pista sin medir, cuestas…): por la sensación de esfuerzo
const metPorEsfuerzo = (rpe) => (rpe >= 9 ? 13 : rpe >= 7 ? 11 : rpe >= 5 ? 9 : 7);

export const ritmo = (c) => (c.km > 0 && c.min > 0 ? c.min / c.km : null); // min/km
export const fmtRitmo = (r) => (r == null ? '—' : `${Math.floor(r)}:${String(Math.round((r % 1) * 60)).padStart(2, '0')} /km`);

/** Gasto de una carrera: el del reloj si lo pusiste; si no, MET × peso × horas (+ lo que cuesta subir el desnivel). */
export function kcalCarrera(c, peso) {
  if (+c.kcalReloj > 0) return { kcal: Math.round(+c.kcalReloj), fuente: 'reloj' };
  if (!(c.min > 0) || !(peso > 0)) return { kcal: null, fuente: null };
  const kmh = c.km > 0 ? c.km / (c.min / 60) : null;
  const met = esSenderismo(c)
    // camino irregular: ×1,2 si no sabes el desnivel; si lo sabes, la subida ya se suma aparte
    ? (kmh ? metAndar(kmh) * ((+c.desnivel || 0) > 0 ? 1 : 1.2) : 5.3) // sin distancia: «senderismo campo a través», 5,3 MET
    : kmh ? metPorVelocidad(kmh) : metPorEsfuerzo(+c.rpe || 6);
  // subir: trabajo mecánico (m·kg·g) con un rendimiento del 25 %
  const subida = (+c.desnivel || 0) * peso * 9.81 / 0.25 / 4184;
  return { kcal: Math.round(met * peso * (c.min / 60) + subida), fuente: 'PARE' };
}

/** ¿Cansa las piernas lo bastante como para notarlo al día siguiente en el gimnasio? */
export const esDura = (c) => esSenderismo(c)
  ? (+c.desnivel || 0) >= 600 || c.min >= 180 || (+c.rpe || 0) >= 8 // una ruta de montaña de verdad también carga las piernas
  : ['series', 'cuestas', 'fartlek', 'progresivo'].includes(c.subtipo) || c.min >= 60 || (+c.rpe || 0) >= 8;

/** ¿Es un día de pierna? (la mitad o más de los ejercicios son de pierna, o está marcado como exigente y lleva pierna) */
export function esDiaPierna(items = []) {
  const conEj = items.map((it) => ej(it.ej)).filter(Boolean);
  if (!conEj.length) return false;
  const pierna = conEj.filter((e) => (e.gp || []).includes('piernas')).length;
  return pierna / conEj.length >= 0.5;
}
const horasEntre = (a, b) => Math.abs(new Date(b) - new Date(a)) / 36e5;
const momento = (s) => s.inicio ?? `${s.fecha}T12:00:00`;

/** Carreras duras en las horas previas a un momento (por defecto, 36 h: «ayer» o esta misma mañana). */
export function carrerasDurasAntes(cuando = new Date().toISOString(), horas = 36, sesiones = app.datos.sesiones) {
  return sesiones.filter((s) => s.tipo === 'carrera' && esDura(s) && new Date(momento(s)) <= new Date(cuando) && horasEntre(momento(s), cuando) <= horas);
}

/** Avisos al apuntar una carrera dura: pierna ayer, o pierna lo próximo que toca. */
export function avisosCarrera(c, sesiones = app.datos.sesiones) {
  if (!esDura(c)) return [];
  const out = [];
  const piernaReciente = sesiones.find((s) => s.tipo !== 'carrera' && s.tipo !== 'wod' && s.ejercicios?.length &&
    horasEntre(momento(s), momento(c)) <= 30 && new Date(momento(s)) <= new Date(momento(c)) && esDiaPierna(s.ejercicios));
  if (piernaReciente) out.push('Ayer (o hoy) hiciste pierna: con las piernas cargadas, series, cuestas o una tirada larga rinden menos y aumentan el riesgo de lesión. Mejor un rodaje suave o dejarlo para otro día.');
  const r = app.datos.rutina, sec = app.datos.secuencia;
  const toca = r?.sesiones[sec?.pendientes?.[0] ?? sec?.siguiente ?? 0];
  if (toca && toca.tipo !== 'wod' && esDiaPierna(toca.items)) out.push(`Lo próximo de tu rutina es «${toca.nombre}», día de pierna: deja al menos 24-48 h después de esta carrera o irás vacío. Si no puedes, mantén los pesos y no lo cuentes como bajón (PARE ya lo tiene en cuenta).`);
  return out;
}

/** Guarda una carrera y devuelve sus avisos. */
export function guardarCarrera(datos) {
  const peso = pesoActual();
  const t = completarTiempos(datos.min, datos.km, datos.ritmo);
  datos = { ...datos, min: t.min, km: t.km };
  const c = {
    id: uuid(), tipo: 'carrera', subtipo: datos.subtipo, fecha: datos.fecha || hoyISO(),
    inicio: datos.inicio ?? (datos.fecha && datos.fecha !== hoyISO() ? `${datos.fecha}T08:00:00` : new Date().toISOString()),
    nombre: nombreTipo(datos.subtipo), min: +datos.min || 0, km: +datos.km || 0, desnivel: +datos.desnivel || 0,
    fc: +datos.fc || null, rpe: +datos.rpe || null, kcalReloj: +datos.kcalReloj || null, detalle: datos.detalle || '', nota: datos.nota || '', parciales: leerParciales(datos.parciales),
    duracion: Math.round((+datos.min || 0) * 60), ejercicios: [],
  };
  c.kcal = kcalCarrera(c, peso).kcal;
  const avisos = avisosCarrera(c);
  app.datos.sesiones.push(c);
  app.datos.sesiones.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { c, avisos };
}
function pesoActual() {
  const m = [...(app.datos.medidas || [])].reverse().find((x) => x.peso > 0);
  return m?.peso ?? app.datos.perfil?.test?.peso ?? 70;
}

/** Kilómetros y minutos por semana (lunes a domingo), las últimas n semanas. */
export function semanasCarrera(n = 8, sesiones = app.datos.sesiones) {
  const lunes = (f) => { const d = new Date(`${f}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const hoy = lunes(hoyISO());
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const d = new Date(`${hoy}T12:00:00`); d.setDate(d.getDate() - 7 * k);
    const ini = d.toISOString().slice(0, 10);
    const cs = sesiones.filter((s) => s.tipo === 'carrera' && !esSenderismo(s) && lunes(s.fecha) === ini);
    const sd = sesiones.filter((s) => s.tipo === 'carrera' && esSenderismo(s) && lunes(s.fecha) === ini);
    out.push({ ini, km: cs.reduce((t, s) => t + (s.km || 0), 0), min: cs.reduce((t, s) => t + (s.min || 0), 0), n: cs.length, kmSend: sd.reduce((t, s) => t + (s.km || 0), 0) });
  }
  return out;
}
/** Mejor ritmo en carreras de al menos esa distancia (5 y 10 km): una marca orientativa, no una carrera oficial. */
export function mejoresRitmos(sesiones = app.datos.sesiones) {
  const cs = sesiones.filter((s) => s.tipo === 'carrera' && !esSenderismo(s) && s.km > 0 && s.min > 0);
  const mejor = (km) => cs.filter((s) => s.km >= km).sort((a, b) => ritmo(a) - ritmo(b))[0] ?? null;
  return { 5: mejor(5), 10: mejor(10), 21: mejor(21.1) };
}
