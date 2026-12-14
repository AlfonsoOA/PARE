// Cálculos de entrenamiento: descansos, duración, volumen, progresión, récords, avisos.
// Las reglas vienen de la especificación (sección Algoritmos y Decisiones de diseño de la v1).
import { cat, ej, GRUPOS } from './catalogo.js';

export const PONDERACION = { principal: 1, secundario: 0.5 };

// ---------- Superseries: bloques ----------
/** Agrupa los ítems de una sesión en bloques (una superserie = varios ítems unidos con `unir`). */
export function bloques(items) {
  const out = [];
  let actual = [];
  items.forEach((it, i) => {
    actual.push({ it, i });
    if (!it.unir || i === items.length - 1) { out.push(actual); actual = []; }
  });
  return out;
}
/** Etiqueta tipo A1, A2, B1… para los ítems en superserie; '' para series simples. */
export function etiquetasBloque(items) {
  const et = items.map(() => '');
  let letra = 0;
  for (const b of bloques(items)) {
    if (b.length > 1) {
      const L = String.fromCharCode(65 + letra++);
      b.forEach((x, k) => (et[x.i] = `${L}${k + 1}`));
    }
  }
  return et;
}

// ---------- Descansos (hoja DESCANSOS) ----------
const COMPUESTO_PESADO = new Set([
  'empuje_horizontal', 'empuje_vertical', 'traccion_vertical', 'traccion_horizontal', 'sentadilla',
  'bisagra_cadera', 'levantamiento_olimpico', 'sentadilla_empuje', 'zancada_unilateral',
]);
/** Multiarticular básico: compuesto de un patrón principal (press, remo, jalón, sentadilla, bisagra…). */
export const esBasico = (e) => !!e && e.mec === 'compuesto' && COMPUESTO_PESADO.has(e.pat);
export function esExigente(e) {
  return esBasico(e) && (e.carga === 'externa' || e.carga === 'peso_corporal');
}
/** Estiramientos y automasaje: se anotan por segundos, no cuentan en el volumen ni tienen progresión. */
export const esMovilidad = (e) => e?.tipo === 'estiramiento' || e?.tipo === 'automasaje';

export function descansoPorDefecto(idEj, objetivo) {
  const e = ej(idEj);
  if (!e) return 90;
  if (esMovilidad(e)) return 15;
  if (e.pat === 'levantamiento_olimpico') return 180;
  if (e.pat === 'salto') return 90;
  if (e.pat === 'locomocion_cardio' || e.ud !== 'repeticiones') return 60;
  const compuesto = e.mec === 'compuesto';
  if (objetivo === 'fuerza') return compuesto ? 240 : 150;
  if (objetivo === 'resistencia') return 60;
  return compuesto ? 150 : 90;
}
export const DESCANSO_ENTRE_SUPERSERIE = 15;

// ---------- Incremento de carga según equipamiento ----------
export function incremento(idEj, ajustes) {
  const e = ej(idEj);
  const inc = ajustes?.incrementos ?? { barra: 2.5, mancuerna: 2, maquina: 5, polea: 5, otro: 2.5 };
  if (!e) return inc.otro;
  if (e.eq === 'barra' || e.eq === 'barra_z') return inc.barra;
  if (e.eq === 'mancuerna' || e.eq === 'kettlebell') return inc.mancuerna;
  if (e.eq === 'maquina') return inc.maquina;
  if (e.eq === 'polea') return inc.polea;
  return inc.otro;
}

// ---------- Carga efectiva y 1RM estimado ----------
export const usaPesoCorporal = (e) => e && (e.carga === 'peso_corporal' || e.carga === 'isometrico_peso_corporal');

/** Carga que mueve de verdad la serie: externa, o peso corporal × fracción + lastre − asistencia. */
export function cargaEfectiva(e, serie, pesoCorporal) {
  if (!e) return 0;
  if (usaPesoCorporal(e)) return (pesoCorporal || 0) * (e.frac ?? 1) + (serie.carga || 0);
  return serie.carga || 0;
}
export const e1rm = (carga, reps) => (carga > 0 && reps > 0 ? carga * (1 + reps / 30) : 0);

// ---------- Duración estimada ----------
export function duracionSesion(items, ajustes) {
  const seg = ajustes?.segPorSerie ?? 40;
  let t = 0;
  for (const b of bloques(items)) {
    const rondas = Math.max(...b.map((x) => x.it.series || 0));
    const tiempoSerie = (x) => (ej(x.it.ej)?.ud === 'tiempo' ? x.it.repMax || seg : seg);
    if (b.length === 1) {
      const x = b[0];
      t += x.it.series * tiempoSerie(x) + Math.max(0, x.it.series - 1) * (x.it.descanso || 90);
    } else {
      const rondaT = b.reduce((s, x) => s + tiempoSerie(x), 0) + (b.length - 1) * DESCANSO_ENTRE_SUPERSERIE;
      const desc = Math.max(...b.map((x) => x.it.descanso || 90));
      t += rondas * rondaT + Math.max(0, rondas - 1) * desc;
    }
    t += 60; // cambio de ejercicio o de bloque
  }
  return t;
}

// ---------- Volumen semanal por grupo (conteo fraccional, máx. una vez por grupo) ----------
export function pesosGrupo(idEj) {
  const e = ej(idEj);
  const w = {};
  if (!e || !e.vol) return w;
  for (const g of e.gp || []) w[g] = Math.max(w[g] || 0, PONDERACION.principal);
  for (const g of e.gs || []) {
    if (g === 'hombros') continue; // hombros se calcula abajo, cabeza a cabeza
    w[g] = Math.max(w[g] || 0, PONDERACION.secundario);
  }
  // Hombros: la mayor de sus cabezas, salvo el deltoides anterior como secundario (press y aperturas lo
  // trabajan siempre; contarlo inflaría el grupo, igual que no se cuenta el antebrazo en los remos).
  const d = pesosDeltoides(idEj);
  const h = Math.max(d.anterior >= PONDERACION.principal ? d.anterior : 0, d.lateral, d.posterior);
  if (h > 0) w.hombros = Math.max(w.hombros || 0, h);
  else if ((e.gp || []).includes('hombros')) w.hombros = PONDERACION.principal; // catálogo sin cabezas (por si acaso)
  return w;
}
export const CABEZAS = ['anterior', 'lateral', 'posterior'];
/** Peso de cada cabeza del deltoides en un ejercicio (principal 1, secundario 0,5). */
export function pesosDeltoides(idEj) {
  const e = ej(idEj);
  const w = { anterior: 0, lateral: 0, posterior: 0 };
  if (!e || !e.vol) return w;
  for (const c of CABEZAS) {
    if ((e.mp || []).includes(`deltoides_${c}`)) w[c] = PONDERACION.principal;
    else if ((e.ms || []).includes(`deltoides_${c}`)) w[c] = PONDERACION.secundario;
  }
  return w;
}
/** Series semanales por cabeza del deltoides, previstas por la rutina. */
export function deltoidesPlanificado(rutina, diasSemana) {
  const v = { anterior: 0, lateral: 0, posterior: 0 };
  if (!rutina?.sesiones?.length) return v;
  const fuerza = rutina.sesiones.filter((s) => s.tipo !== 'wod');
  if (!fuerza.length) return v;
  const factor = (diasSemana || fuerza.length) / fuerza.length;
  for (const s of fuerza) for (const it of s.items) {
    const d = pesosDeltoides(it.ej);
    for (const c of CABEZAS) v[c] += it.series * d[c] * factor;
  }
  for (const c of CABEZAS) v[c] = Math.round(v[c] * 2) / 2;
  return v;
}
/** Series hechas por cabeza en la semana que empieza en `isoLunes`. */
export function deltoidesSemana(sesiones, isoLunes) {
  const v = { anterior: 0, lateral: 0, posterior: 0 };
  for (const s of sesiones) {
    if (lunes(s.fecha) !== isoLunes) continue;
    for (const x of s.ejercicios) {
      const n = x.series.filter((z) => z.hecha).length;
      const d = pesosDeltoides(x.ej);
      for (const c of CABEZAS) v[c] += n * d[c];
    }
  }
  return v;
}
/** Mínimo orientativo de series directas+indirectas para las cabezas lateral y posterior (la anterior va sobrada con los press). */
export const MIN_CABEZA = (dias) => ((dias || 4) <= 3 ? 4 : 6);
export function lunes(iso) {
  const d = new Date(iso + 'T12:00:00');
  const dia = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dia);
  return d.toISOString().slice(0, 10);
}
export function volumenSesionHecha(s) {
  const v = Object.fromEntries(GRUPOS.map((g) => [g, 0]));
  for (const x of s.ejercicios) {
    const n = x.series.filter((z) => z.hecha).length;
    for (const [g, w] of Object.entries(pesosGrupo(x.ej))) v[g] += n * w;
  }
  return v;
}
export function volumenSemana(sesiones, isoLunes) {
  const v = Object.fromEntries(GRUPOS.map((g) => [g, 0]));
  for (const s of sesiones) {
    if (lunes(s.fecha) !== isoLunes) continue;
    const vs = volumenSesionHecha(s);
    for (const g of GRUPOS) v[g] += vs[g];
  }
  return v;
}
/** Series semanales previstas por la rutina (cada sesión de la secuencia, una vez por semana si caben). */
export function volumenPlanificado(rutina, diasSemana) {
  const v = Object.fromEntries(GRUPOS.map((g) => [g, 0]));
  if (!rutina?.sesiones?.length) return v;
  // los días de WOD no suman volumen de musculación ni cuentan para repartir la semana
  const ses = rutina.sesiones.filter((s) => s.tipo !== 'wod');
  if (!ses.length) return v;
  const factor = (diasSemana || ses.length) / ses.length;
  for (const s of ses) for (const it of s.items) {
    for (const [g, w] of Object.entries(pesosGrupo(it.ej))) v[g] += it.series * w * factor;
  }
  for (const g of GRUPOS) v[g] = Math.round(v[g] * 2) / 2;
  return v;
}
export const BANDA = { min: 10, max: 20 }; // RANGOS_VOLUMEN V02 (moderado), por grupo y semana
// "Piernas" junta cuádriceps, isquios, glúteos y gemelos: su banda es mayor. "Hombros" junta tres cabezas
// y recibe mucho trabajo indirecto de los press (la anterior), así que su techo es algo más alto. Antebrazos, core y cuello, más baja.
export const BANDA_GRUPO = { piernas: { min: 16, max: 40 }, hombros: { min: 10, max: 24 }, core: { min: 4, max: 20 }, antebrazos: { min: 0, max: 16 }, cuello: { min: 0, max: 12 } };
/** Banda semanal de un grupo. Con 2-3 días a la semana el mínimo baja (6 series; piernas 10): llegar a 10 por grupo no cabe. */
export function banda(g, dias = 4) {
  const b = BANDA_GRUPO[g] ?? BANDA;
  return dias <= 3 && b.min ? { min: g === 'piernas' ? 10 : 6, max: b.max } : b;
}

// ---------- Comprobación de superseries (criterio anatómico y funcional) ----------
export function comprobarSuperserie(idA, idB) {
  const a = ej(idA), b = ej(idB);
  if (!a || !b) return null;
  const musA = new Set([...(a.mp || []), ...(a.ms || [])]);
  const comparten = [...(b.mp || []), ...(b.ms || [])].filter((m) => musA.has(m));
  const gruposComunes = (a.gp || []).filter((g) => (b.gp || []).includes(g));
  if (esExigente(a) && esExigente(b)) {
    return { nivel: 'aviso', tipo: 'exigente', texto: `${a.n} + ${b.n}: dos básicos pesados seguidos. El segundo va a salir peor.` };
  }
  if (esBasico(a) && esBasico(b) && comparten.length) {
    const m = cat.etiquetas.musculo?.[comparten[0]] ?? comparten[0];
    return { nivel: 'aviso', tipo: 'comparten', texto: `${b.n} tras ${a.n}: comparten ${m.toLowerCase()}, que ya llega cansado.` };
  }
  // Un básico + un ejercicio de apoyo del mismo grupo (fondos + aperturas): superserie buscada, solo se etiqueta.
  if (comparten.length && esBasico(a) !== esBasico(b)) {
    return { nivel: 'etiqueta', tipo: esBasico(a) ? 'agotamiento' : 'prefatiga',
      texto: esBasico(a) ? 'Superserie de agotamiento' : 'Superserie de prefatiga' };
  }
  return null;
}
export function avisosSuperseries(items) {
  const out = [];
  for (const b of bloques(items)) {
    for (let k = 0; k < b.length - 1; k++) {
      const r = comprobarSuperserie(b[k].it.ej, b[k + 1].it.ej);
      if (r) out.push({ ...r, i: b[k + 1].i });
    }
  }
  return out;
}

// ---------- Molestias (RESTRICCIONES_DOLOR) ----------
/** Regla que se aplica a un ejercicio para las zonas declaradas. Manda la regla del ejercicio sobre la del patrón. */
export function restriccion(idEj, zonas) {
  if (!zonas?.length) return null;
  const e = ej(idEj);
  if (!e) return null;
  const orden = { evitar: 3, precaucion: 2, recomendado: 1 };
  let mejor = null;
  for (const z of zonas) {
    const deEj = cat.restricciones.filter((r) => r.zona === z && r.tipo === 'ejercicio' && r.objetivo === idEj);
    const dePat = cat.restricciones.filter((r) => r.zona === z && r.tipo === 'patron' && r.objetivo === e.pat);
    const cand = deEj.length ? deEj : dePat;
    for (const r of cand) if (!mejor || orden[r.nivel] > orden[mejor.nivel]) mejor = r;
  }
  return mejor;
}

// ---------- Progresión y récords ----------
/** Historial de un ejercicio: [{fecha, series:[{carga, reps, efectiva}]}], de más antiguo a más reciente. */
export function historialEjercicio(sesiones, idEj, pesoEn) {
  const e = ej(idEj);
  const out = [];
  for (const s of sesiones) {
    for (const x of s.ejercicios) {
      if (x.ej !== idEj) continue;
      const pc = pesoEn ? pesoEn(s.fecha) : 0;
      const series = x.series.filter((z) => z.hecha && z.reps > 0)
        .map((z) => ({ carga: z.carga, reps: z.reps, efectiva: cargaEfectiva(e, z, pc) }));
      // sesión hecha tras una carrera dura: en pierna, no se lee como bajón
      if (series.length) out.push({ fecha: s.fecha, sesion: s.id, series, fatiga: !!s.trasCarrera && (e?.gp || []).includes('piernas') });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}
export function mejorSerie(series) {
  let m = null;
  for (const z of series) {
    const v = e1rm(z.efectiva, z.reps);
    if (!m || v > m.e1rm) m = { ...z, e1rm: v };
  }
  return m;
}
/** Récords de repeticiones: para cada nº de repeticiones, la mayor carga efectiva. */
export function recordsReps(hist) {
  const r = {};
  for (const h of hist) for (const z of h.series) {
    if (!r[z.reps] || z.efectiva > r[z.reps].efectiva) r[z.reps] = { ...z, fecha: h.fecha };
  }
  return r;
}
/** Qué se ha batido en la última sesión respecto a todo lo anterior. */
export function novedades(hist) {
  if (!hist.length) return [];
  const ult = hist.at(-1), previas = hist.slice(0, -1);
  if (!previas.length) return [];
  const out = [];
  const mejorAntes = Math.max(...previas.map((h) => mejorSerie(h.series).e1rm));
  const mUlt = mejorSerie(ult.series);
  if (mUlt.e1rm > mejorAntes + 0.01) out.push({ tipo: '1rm', serie: mUlt });
  const rec = recordsReps(previas);
  for (const z of ult.series) {
    // récord de repeticiones: más carga que nunca para ese número de repeticiones o más
    const antes = Object.entries(rec).filter(([r]) => +r >= z.reps).map(([, v]) => v.efectiva);
    if (z.efectiva > 0 && (!antes.length || z.efectiva > Math.max(...antes) + 0.01)) {
      out.push({ tipo: 'reps', serie: z }); break;
    }
  }
  return out;
}
export const PLAZO_ESTANCAMIENTO = { principiante: 17, intermedio: 35, avanzado: 70 }; // días (2,5 / 5 / 10 semanas)

/** Estado de un ejercicio: progresando, estable, estancado o bajando (en déficit, mantener cuenta como bien). */
export function estadoEjercicio(hist, nivel, faseDieta, hoy, tope = null) {
  if (hist.length < 3) return { estado: 'nuevo' };
  // al tope de la máquina: no es un estancamiento tuyo, es que no hay más peso
  const alTope = tope != null && Math.max(...hist.at(-1).series.map((z) => z.carga ?? 0)) >= tope - 0.01;
  let mejor = 0, ultimaMejora = hist[0].fecha;
  const recs = {};
  for (const h of hist) {
    const m = mejorSerie(h.series).e1rm;
    let mejora = m > mejor + 0.01;
    for (const z of h.series) {
      const antes = Object.entries(recs).filter(([r]) => +r >= z.reps).map(([, v]) => v);
      if (antes.length && z.efectiva > Math.max(...antes) + 0.01) mejora = true;
      if (!recs[z.reps] || z.efectiva > recs[z.reps]) recs[z.reps] = z.efectiva;
    }
    if (mejora) ultimaMejora = h.fecha;
    mejor = Math.max(mejor, m);
  }
  const dias = (new Date(hoy) - new Date(ultimaMejora)) / 864e5;
  // Bajando = un descenso claro y sostenido, no quedarse algo por debajo de UN día excepcional:
  // la media de las 3 últimas sesiones cae más de un 5 % frente a la media de las 3 anteriores,
  // y ninguna de las 3 últimas se acerca a tu mejor marca (dentro del 3 %).
  const validas = hist.filter((h) => !h.fatiga).map((h) => mejorSerie(h.series).e1rm);
  const ultimas = validas.slice(-3), previas = validas.slice(-6, -3);
  const media = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const bajando = ultimas.length === 3 && previas.length >= 2
    && media(ultimas) < media(previas) * 0.95 && ultimas.every((v) => v < mejor * 0.97);
  if (bajando) return { estado: 'bajando', dias };
  if (alTope && dias >= 14) return { estado: 'tope', dias };
  const plazo = PLAZO_ESTANCAMIENTO[nivel] ?? 35;
  if (dias > plazo) {
    if (faseDieta === 'deficit') return { estado: 'mantiene', dias };
    return { estado: 'estancado', dias };
  }
  return { estado: dias < 14 ? 'progresando' : 'estable', dias };
}

/** Doble progresión: propuesta para la próxima vez a partir de lo hecho hoy. */
export function proponerSiguiente(item, hecho, ajustes, tope = null) {
  // tu máximo de repeticiones (Ajustes): ningún rango pide más que eso
  // (solo con peso: una plancha en segundos o un bicho muerto a 19 repeticiones de control no se tocan)
  const rmax = +ajustes?.repsMax || 0;
  if (rmax && item.repMax > rmax && ej(item.ej)?.carga === 'externa') item = { ...item, repMax: rmax, repMin: Math.min(item.repMin, rmax) };
  const e = ej(item.ej);
  if (esMovilidad(e)) return { prop: { ...item }, motivo: 'Estiramiento: se mantiene igual.' };
  const series = (hecho?.series || []).filter((z) => z.hecha);
  const prop = { ...item };
  if (!series.length) return { prop, motivo: 'Sin series hechas: se mantiene.' };
  const cargaHoy = Math.max(...series.map((z) => z.carga ?? 0));
  // pesos de cada serie tal como se hicieron (pirámide, bajada en la última…)
  prop.cargas = series.map((z) => z.carga ?? 0);
  prop.carga = cargaHoy;
  const completas = series.length >= item.series && series.every((z) => (z.reps || 0) >= item.repMax);
  if (usaPesoCorporal(e) && !(cargaHoy > 0)) {
    if (!completas) return { prop, motivo: `Aún no has llegado a ${item.repMax} repeticiones en todas las series: mismo planteamiento.` };
    if (item.repMax < 20) {
      prop.repMin = item.repMin + 2; prop.repMax = item.repMax + 2;
      return { prop, motivo: `Todas las series a ${item.repMax}: sube el rango a ${prop.repMin}-${prop.repMax} (o añade lastre).` };
    }
    prop.cargas = prop.cargas.map(() => incremento(item.ej, ajustes));
    prop.carga = incremento(item.ej, ajustes);
    return { prop, motivo: 'Rango alto completado: empieza a añadir lastre.' };
  }
  // Doble progresión SERIE A SERIE: sube solo la serie que llegó al tope de repeticiones (en una pirámide,
  // las series ligeras suben antes que la pesada; si empezaste con poco peso, se corrige solo).
  const inc = incremento(item.ej, ajustes);
  let suben = series.map((z, k) => ((z.reps || 0) >= item.repMax ? k : -1)).filter((k) => k >= 0);
  if (!suben.length) return { prop, motivo: `Ninguna serie llegó a ${item.repMax} repeticiones: mismos pesos.` };
  prop.cargas = prop.cargas.map((c, k) => (suben.includes(k) ? c + inc : c));
  // Tope de la máquina: el peso no pasa del máximo; cuando ya no puede subir, se progresa en repeticiones
  if (tope != null) {
    const topadas = suben.filter((k) => series[k].carga >= tope - 0.01);
    prop.cargas = prop.cargas.map((c) => Math.min(c, tope));
    prop.carga = Math.max(...prop.cargas);
    if (topadas.length === suben.length) {
      if (!completas) return { prop, motivo: `Al tope de la máquina: mismo peso hasta que todas las series lleguen a ${item.repMax} repeticiones.` };
      // techo de repeticiones: 20 en aislamiento; 15 en multiarticulares (a 20, una hack o un remo pesado son más ahogo que músculo)
      // y nunca por encima del máximo que la persona quiere hacer (Ajustes): pasado ese punto se aburre y no las hace
      const techo = Math.min(e?.mec === 'compuesto' ? 15 : 20, +ajustes?.repsMax || 99);
      if (item.repMax < techo) {
        prop.repMax = Math.min(techo, item.repMax + 2); prop.repMin = Math.min(item.repMin + 2, prop.repMax);
        return { prop, motivo: `Al tope de la máquina: en vez de peso, sube repeticiones (rango ${prop.repMin}-${prop.repMax}). Haz la bajada lenta, en 3 segundos.`, sube: true };
      }
      prop.repMax = Math.min(item.repMax, techo); prop.repMin = Math.min(item.repMin, prop.repMax);
      return { prop, motivo: `Al tope de la máquina y ya llegas a ${techo} repeticiones: toca cambiarlo por un ejercicio más duro. Elige uno abajo o, en la sesión, ··· → Sustituir por otro.`, cambiar: true };
    }
    suben = suben.filter((k) => !topadas.includes(k)); // las que ya están al tope no suben
  }
  prop.carga = Math.max(...prop.cargas);
  if (suben.length === series.length) return { prop, motivo: `Todas las series a ${item.repMax}: sube el peso de cada una y vuelve a ${item.repMin} repeticiones.`, sube: true };
  const nombres = suben.map((k) => k + 1);
  const lista = nombres.length === 1 ? `la serie ${nombres[0]}` : `las series ${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
  return { prop, motivo: `Sube solo ${lista}, que ${nombres.length === 1 ? 'llegó' : 'llegaron'} a ${item.repMax} repeticiones; las demás, con el mismo peso.`, sube: true };
}

// ---------- Nivel ----------
const MESES_EXPERIENCIA = { nunca: 0, menos6m: 3, '6a24m': 12, '2a5a': 36, mas5a: 72 };
export function nivelActual(perfil, sesiones) {
  let meses = MESES_EXPERIENCIA[perfil?.test?.experiencia] ?? (perfil?.nivel === 'avanzado' ? 36 : perfil?.nivel === 'intermedio' ? 12 : 0);
  if (sesiones.length) {
    const primera = sesiones.reduce((m, s) => (s.fecha < m ? s.fecha : m), sesiones[0].fecha);
    const mesesApp = (Date.now() - new Date(primera)) / (864e5 * 30.4);
    const porSemana = sesiones.length / Math.max(1, mesesApp * 4.35);
    if (porSemana >= 2) meses += mesesApp;
  }
  return meses < 9 ? 'principiante' : meses < 48 ? 'intermedio' : 'avanzado';
}

/** Ejercicios que pueden sustituir a uno: sus variantes y los del mismo patrón de movimiento, sin los que debas evitar. */
export function alternativasDe(id, molestias) {
  const e = cat.porId.get(id);
  const fam = e?.fam ? cat.variantes[e.fam] || [] : [];
  const mismoPatron = cat.ejercicios.filter((y) => y.pat === e?.pat).map((y) => y.id);
  return [...new Set([...fam, ...mismoPatron])].filter((x) => x !== id && restriccion(x, molestias)?.nivel !== 'evitar');
}
