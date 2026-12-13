// Secuencia de sesiones, sesión en curso y cierre de sesión.
import { app, uuid, hoyISO } from './estado.svelte.js';
import { ej } from './catalogo.js';
import { duracionSesion, proponerSiguiente, usaPesoCorporal, esMovilidad, alternativasDe } from './entreno.js';
import { carrerasDurasAntes, esDiaPierna, nombreTipo } from './carrera.js';

// ---------- Secuencia: lo que toca ----------
export function sesionPropuesta(d = app.datos) {
  const r = d.rutina;
  if (!r?.sesiones?.length) return null;
  const sec = d.secuencia;
  const n = r.sesiones.length;
  const pend = (sec.pendientes || []).filter((i) => i < n);
  const idx = pend.length ? pend[0] : (sec.siguiente ?? 0) % n;
  return { idx, sesion: r.sesiones[idx], pendiente: pend.length > 0 };
}
/** Registra que se ha hecho la sesión `j` y deja pendiente la que tocaba si era otra. */
export function marcarHecha(j) {
  const sec = app.datos.secuencia;
  const n = app.datos.rutina.sesiones.length;
  sec.pendientes ||= [];
  sec.saltos ||= {};
  const prop = sesionPropuesta();
  const r = app.datos.rutina;
  if (sec.pendientes.includes(j)) {
    sec.pendientes.splice(sec.pendientes.indexOf(j), 1);
  } else {
    const tocaba = (sec.siguiente ?? 0) % n;
    if (j !== tocaba && !sec.pendientes.includes(tocaba)) sec.pendientes.push(tocaba);
    sec.siguiente = (j + 1) % n;
  }
  if (prop && prop.idx !== j) {
    const id = r.sesiones[prop.idx].id;
    sec.saltos[id] = (sec.saltos[id] || 0) + 1;
  }
  sec.saltos[r.sesiones[j].id] = 0;
}
/** «Que toque esta»: la sesión i pasa a ser la siguiente y se olvidan las pendientes. */
export function hacerQueToque(i) {
  const sec = app.datos.secuencia;
  app.datos.secuencia = { siguiente: i, pendientes: [], saltos: sec?.saltos || {} };
}
/** Borra una sesión hecha; si era la última de la rutina, «lo que toca» vuelve a como estaba antes de hacerla. */
export function borrarSesion(id) {
  const ss = app.datos.sesiones;
  const i = ss.findIndex((y) => y.id === id);
  if (i < 0) return;
  const [x] = ss.splice(i, 1);
  const ultimaDeRutina = !ss.some((y) => y.sesionId && (y.inicio ?? y.fecha) > (x.inicio ?? x.fecha));
  if (x.secuenciaAntes && x.sesionId && ultimaDeRutina) app.datos.secuencia = x.secuenciaAntes;
}
/**
 * Corrige el ejercicio de una sesión ya hecha (p. ej., hiciste dominadas normales y estaba apuntado «lastradas»):
 * esas series pasan al historial del ejercicio correcto. Si era la última vez que se hizo ese día, el ejercicio
 * de la rutina recupera los pesos de la vez anterior (los de hoy eran de otro ejercicio).
 */
export function corregirEjercicioSesion(sesion, x, nuevoId) {
  const viejo = x.ej;
  if (!nuevoId || nuevoId === viejo) return;
  x.ej = nuevoId;
  const it = app.datos.rutina?.sesiones.find((s) => s.id === sesion.sesionId)?.items.find((y) => y.uid === x.uid && y.ej === viejo);
  if (!it) return;
  const posteriores = app.datos.sesiones.some((s) => s !== sesion && s.sesionId === sesion.sesionId && (s.inicio ?? s.fecha) > (sesion.inicio ?? sesion.fecha));
  if (posteriores) return;
  const previa = ultimaVez(viejo, app.datos, sesion.sesionId);
  const hechas = previa?.series.filter((z) => z.carga != null) ?? [];
  if (hechas.length) { it.cargas = hechas.map((z) => z.carga); it.carga = Math.max(...it.cargas); }
}
export function retomarDesdeElPrincipio() {
  app.datos.secuencia = { siguiente: 0, pendientes: [], saltos: {} };
}
export function diasSinEntrenar(d = app.datos) {
  const ult = d.sesiones.at(-1);
  if (!ult) return null;
  return Math.floor((new Date(hoyISO()) - new Date(ult.fecha)) / 864e5);
}
/** Aviso de sesión esquivada (dos veces seguidas). */
export function sesionEsquivada(d = app.datos) {
  const r = d.rutina;
  if (!r) return null;
  for (const s of r.sesiones) {
    const n = d.secuencia.saltos?.[s.id] || 0;
    if (n >= 2) {
      const ultima = [...d.sesiones].reverse().find((x) => x.sesionId === s.id);
      const dias = ultima ? Math.floor((new Date(hoyISO()) - new Date(ultima.fecha)) / 864e5) : null;
      const nombre = /pierna/i.test(s.nombre) ? 'la pierna' : `«${s.nombre}»`;
      const ella = /pierna/i.test(s.nombre) ? ' Ella no se olvida de ti.' : '';
      const tiempo = dias != null && dias >= 14 ? `${Math.floor(dias / 7)} semanas` : `${n} veces seguidas`;
      return { id: `esquiva-${s.id}-${n}`, texto: `Llevas ${tiempo} esquivando ${nombre}.${ella}`, pierna: esPierna(s) };
    }
  }
  return null;
}

// ---------- Patas de flamenco ----------
// Días de pierna: los que se llaman «pierna» o en los que al menos la mitad de los ejercicios son de pierna.
const esPierna = (s) => s?.tipo !== 'wod' && (/pierna/i.test(s?.nombre || '') || esDiaPierna(s?.items));
const dePierna = (id) => (ej(id)?.gp || []).includes('piernas');
/** Series de pierna hechas en una sesión guardada frente a las que pedía su día de la rutina. */
function seriesPierna(ses, dia) {
  const plan = (dia?.items || []).filter((it) => dePierna(it.ej)).reduce((a, it) => a + (+it.series || 0), 0);
  const hechas = (ses.ejercicios || []).filter((x) => dePierna(x.ej)).reduce((a, x) => a + x.series.filter((z) => z.hecha).length, 0);
  return { plan, hechas };
}
/**
 * El flamenco sale si: (1) dos días de pierna seguidos esquivados; (2) los dos últimos días de pierna,
 * a medias (menos del 60 % de las series de pierna previstas); (3) con dos o más días de pierna en la rutina,
 * en las últimas 4 semanas uno se hace y otro casi nunca (≤1 vez frente a ≥3).
 */
export function patasDeFlamenco(d = app.datos) {
  const r = d.rutina;
  const dias = (r?.sesiones || []).filter(esPierna);
  if (!dias.length) return null;
  const hoy = hoyISO();
  const semana = (() => { const f = new Date(hoy); f.setDate(f.getDate() - ((f.getDay() + 6) % 7)); return f.toISOString().slice(0, 10); })();
  // 1. Esquivados seguidos
  for (const s of dias) {
    const n = d.secuencia?.saltos?.[s.id] || 0;
    if (n >= 2) return { id: `flamenco-salta-${s.id}-${n}`, motivo: 'salta', sesionId: s.id, texto: `Te has saltado «${s.nombre}» ${n} veces seguidas.` };
  }
  // 2. Los dos últimos días de pierna, a medias
  const ids = new Set(dias.map((s) => s.id));
  const hechasPierna = d.sesiones.filter((x) => ids.has(x.sesionId) && x.tipo !== 'carrera');
  const ult = hechasPierna.slice(-2).map((x) => ({ x, ...seriesPierna(x, dias.find((s) => s.id === x.sesionId)) }));
  if (ult.length === 2 && ult.every((u) => u.plan >= 4 && u.hechas < 0.6 * u.plan)) {
    const h = ult.reduce((a, u) => a + u.hechas, 0), p = ult.reduce((a, u) => a + u.plan, 0);
    return { id: `flamenco-medias-${ult[1].x.fecha}`, motivo: 'medias', texto: `Tus dos últimos días de pierna se quedaron a medias: ${h} de ${p} series de pierna.` };
  }
  // 3. Uno de los días de pierna, siempre el que cae
  if (dias.length >= 2) {
    const desde = new Date(hoy); desde.setDate(desde.getDate() - 28);
    const recientes = d.sesiones.filter((x) => new Date(x.fecha) >= desde && x.tipo !== 'carrera');
    if (recientes.length >= 6) {
      const cuenta = dias.map((s) => ({ s, n: recientes.filter((x) => x.sesionId === s.id).length }));
      const max = cuenta.reduce((a, c) => (c.n > a.n ? c : a));
      const min = cuenta.reduce((a, c) => (c.n < a.n ? c : a));
      if (max.n >= 3 && min.n <= 1) {
        return { id: `flamenco-siempre-${min.s.id}-${semana}`, motivo: 'siempre', sesionId: min.s.id, texto: `En 4 semanas: «${max.s.nombre}» ${max.n} veces y «${min.s.nombre}» ${min.n === 0 ? 'ninguna' : 'una'}. Siempre cae el mismo día de pierna.` };
      }
    }
  }
  return null;
}

// ---------- Sesión en curso ----------
export function pesoEnFecha(fecha, d = app.datos) {
  const ms = d.medidas.filter((m) => m.peso && m.fecha <= fecha);
  return (ms.at(-1) ?? d.medidas.find((m) => m.peso))?.peso ?? null;
}
/** Última vez que se hizo el ejercicio. Con `sesionId`, primero la última vez en ese mismo día de la rutina
 *  (mismo orden, mismo cansancio previo); si nunca se hizo ese día, la última vez en cualquier día. */
export function ultimaVez(idEj, d = app.datos, sesionId = null) {
  const buscar = (mismoDia) => {
    for (let i = d.sesiones.length - 1; i >= 0; i--) {
      if (mismoDia && d.sesiones[i].sesionId !== sesionId) continue;
      const x = d.sesiones[i].ejercicios.find((e) => e.ej === idEj && e.series.some((z) => z.hecha));
      if (x) return { fecha: d.sesiones[i].fecha, series: x.series.filter((z) => z.hecha), mismoDia: !!mismoDia };
    }
    return null;
  };
  return (sesionId && buscar(true)) || buscar(false);
}
// ---------- Rotación A/B de accesorios ----------
// Un ejercicio con `alt` alterna con él cada vez que toca ese día; cada versión guarda su propio peso.
// Tras hacer una versión se marca `rotarAhora` y el cambio se aplica al empezar la siguiente sesión de ese día
// (así la propuesta «para la próxima» de hoy se guarda en la versión que se ha hecho).
export function intercambiarRotacion(it) {
  if (!it?.alt) return;
  const { ej: e, carga, cargas } = it.alt;
  it.alt = { ej: it.ej, carga: it.carga ?? null, cargas: it.cargas };
  it.ej = e; it.carga = carga ?? null; it.cargas = cargas;
  it.rotarAhora = false;
}
/**
 * Peso con el que empieza la serie k: el de esa misma serie guardado en la rutina (pirámides incluidas);
 * si no hay, el peso único del ejercicio; si tampoco, lo que hiciste en esa serie la última vez.
 */
export function cargaSerie(it, previa, k) {
  if (it.cargas?.length) return it.cargas[Math.min(k, it.cargas.length - 1)] ?? it.carga ?? null;
  if (it.carga != null) return it.carga;
  const ps = previa?.series;
  return ps?.length ? (ps[Math.min(k, ps.length - 1)].carga ?? null) : null;
}
function repsObjetivo(it, previa, k, carga) {
  const z = previa?.series?.[k];
  if (z && carga != null && (z.carga ?? 0) === (carga ?? 0)) return Math.min(it.repMax, (z.reps || it.repMin) + 1);
  return it.repMin;
}
export function nuevaSerie(it, previa, k) {
  const carga = cargaSerie(it, previa, k);
  return { carga, reps: repsObjetivo(it, previa, k, carga), hecha: false, rir: null };
}
export function iniciarSesion(idx, items = null, nombre = null) {
  const r = app.datos.rutina;
  const s = idx != null ? r.sesiones[idx] : null;
  if (s?.tipo === 'wod') { app.vista = { nombre: 'wod', sesionIdx: idx, acento: 'entrenar' }; return; }
  if (!items && s) for (const it of s.items) if (it.alt && it.rotarAhora) intercambiarRotacion(it);
  const base = items ?? s?.items ?? [];
  app.sesionActiva = {
    id: uuid(), fecha: hoyISO(), inicio: Date.now(), sesionIdx: idx, sesionId: s?.id ?? null,
    nombre: nombre ?? s?.nombre ?? 'Sesión libre', rutinaVersion: r?.version ?? null,
    estimada: duracionSesion(base, app.datos.ajustes),
    ejercicios: base.map((it) => {
      const previa = ultimaVez(it.ej, app.datos, s?.id ?? null);
      return {
        uid: it.uid ?? uuid(), ej: it.ej, unir: !!it.unir, descanso: it.descanso, nota: it.nota ?? '',
        objetivo: { series: it.series, repMin: it.repMin, repMax: it.repMax, carga: it.carga, rpe: it.rpe ?? null, rir: it.rir ?? null, topSet: !!it.topSet },
        series: Array.from({ length: it.series }, (_, k) => nuevaSerie(it, previa, k)),
      };
    }),
    descanso: null,
  };
  // ¿Vienes de una carrera dura (series, cuestas, tirada larga…) en las últimas 36 h? Se avisa y no se lee como bajón
  const dura = carrerasDurasAntes()[0];
  if (dura) app.sesionActiva.trasCarrera = { subtipo: dura.subtipo, fecha: dura.fecha, nombre: nombreTipo(dura.subtipo) };
  app.vista = { nombre: 'sesion', acento: 'entrenar' };
}
export function terminarSesion() {
  const sa = app.sesionActiva;
  if (!sa) return;
  const hecha = {
    id: sa.id, fecha: sa.fecha, inicio: new Date(sa.inicio).toISOString(), duracion: Math.round((Date.now() - sa.inicio) / 1000),
    estimada: sa.estimada, sesionId: sa.sesionId, nombre: sa.nombre, rutinaVersion: sa.rutinaVersion,
    ejercicios: sa.ejercicios.map((x) => ({ uid: x.uid, ej: x.ej, unir: x.unir, descanso: x.descanso, objetivo: x.objetivo, series: x.series.map((z) => ({ ...z })) })),
    nota: '', sensacion: null,
    ...(sa.trasCarrera ? { trasCarrera: sa.trasCarrera } : {}),
    // para poder deshacer «lo que toca» si se borra esta sesión
    secuenciaAntes: app.datos.secuencia ? JSON.parse(JSON.stringify(app.datos.secuencia)) : null,
  };
  app.datos.sesiones.push(hecha);
  app.datos.sesiones.sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (sa.sesionIdx != null && app.datos.rutina) marcarHecha(sa.sesionIdx);
  // Los pesos de cada serie pasan a la rutina tal cual se hicieron (pirámides incluidas), aunque luego no se pulse «Guardar».
  const ses = app.datos.rutina?.sesiones.find((y) => y.id === sa.sesionId);
  if (ses) hecha.cambiosRutina = cambiosDeEjercicios(ses, hecha.ejercicios);
  if (ses) for (const x of hecha.ejercicios) {
    const it = ses.items.find((y) => y.uid === x.uid);
    // Series añadidas o quitadas de la lista durante la sesión: cambio a propósito, se queda en la rutina (las que solo quedan sin marcar, no)
    if (it && x.series.length && x.objetivo?.series != null && x.series.length !== x.objetivo.series) it.series = x.series.length;
    const hechas = x.series.filter((z) => z.hecha && z.carga != null);
    // ¿Has movido más que el «máximo de la máquina» (otra máquina, otra pila)? Entonces no era el máximo: se quita
    const tp = app.datos.topes?.[x.ej];
    if (tp != null && hechas.some((z) => z.carga > tp + 0.01)) delete app.datos.topes[x.ej];
    if (it && it.alt && it.ej === x.ej && x.series.some((z) => z.hecha)) it.rotarAhora = true;
    if (!it || !hechas.length) continue;
    it.cargas = hechas.map((z) => z.carga);
    it.carga = Math.max(...it.cargas);
  }
  app.sesionActiva = null;
  app.vista = { nombre: 'fin', id: hecha.id, acento: 'entrenar' };
}
/**
 * Ejercicios añadidos o sustituidos durante la sesión: pasan a la rutina (cambio hecho a propósito).
 * Los quitados de la sesión no se quitan de la rutina (puede ser solo por hoy): se apuntan para ofrecerlo al terminar.
 * Devuelve la lista de cambios, con lo que hace falta para deshacerlos.
 */
function cambiosDeEjercicios(ses, ejercicios) {
  const cambios = [];
  for (const [k, x] of ejercicios.entries()) {
    const it = ses.items.find((y) => y.uid === x.uid);
    if (it && it.ej !== x.ej) {
      cambios.push({ tipo: 'sustituido', uid: it.uid, de: it.ej, a: x.ej, antes: JSON.parse(JSON.stringify(it)) });
      it.ej = x.ej; it.carga = null; it.cargas = undefined;
    } else if (!it) {
      const nuevo = { uid: x.uid, ej: x.ej, series: x.series.length || 3, repMin: x.objetivo?.repMin ?? 8, repMax: x.objetivo?.repMax ?? 12, carga: null, descanso: x.descanso ?? 90, unir: false };
      // se coloca detrás del ejercicio que lo precedía en la sesión
      const prev = ejercicios.slice(0, k).reverse().map((y) => ses.items.findIndex((z) => z.uid === y.uid)).find((j) => j >= 0);
      ses.items.splice(prev != null ? prev + 1 : ses.items.length, 0, nuevo);
      cambios.push({ tipo: 'anadido', uid: x.uid, a: x.ej });
    }
  }
  for (const it of ses.items) if (!ejercicios.some((x) => x.uid === it.uid)) cambios.push({ tipo: 'quitado', uid: it.uid, de: it.ej });
  return cambios;
}
/** Deshace (o, si es un ejercicio quitado hoy, aplica) un cambio de la rutina hecho al terminar la sesión. */
export function alternarCambioRutina(hecha, c) {
  const ses = app.datos.rutina?.sesiones.find((y) => y.id === hecha.sesionId);
  if (!ses) return;
  const i = ses.items.findIndex((y) => y.uid === c.uid);
  if (c.tipo === 'sustituido') {
    if (!c.deshecho && i >= 0) { c.despues = JSON.parse(JSON.stringify(ses.items[i])); ses.items[i] = JSON.parse(JSON.stringify(c.antes)); }
    else if (c.deshecho && i >= 0 && c.despues) ses.items[i] = JSON.parse(JSON.stringify(c.despues));
  } else if (c.tipo === 'anadido') {
    if (!c.deshecho && i >= 0) { c.item = ses.items.splice(i, 1)[0]; c.pos = i; }
    else if (c.deshecho && c.item) ses.items.splice(Math.min(c.pos ?? ses.items.length, ses.items.length), 0, c.item);
  } else if (c.tipo === 'quitado') {
    if (!c.deshecho && i >= 0) { c.item = ses.items.splice(i, 1)[0]; c.pos = i; }
    else if (c.deshecho && c.item) ses.items.splice(Math.min(c.pos ?? ses.items.length, ses.items.length), 0, c.item);
  }
  c.deshecho = !c.deshecho;
}
export function cancelarSesion() {
  app.sesionActiva = null;
  app.vista = null;
}

/** Propuestas "para la próxima" de una sesión hecha, ítem a ítem de la rutina. */
/** ¿Parece que este ejercicio está al tope de la máquina? Mismo peso máximo en las 3 últimas sesiones
 *  aunque en las anteriores ya llegaba al tope de repeticiones (le tocaba subir y no subió). */
export function sospechaTope(it, hecho) {
  if (!hecho || usaPesoCorporal(ej(it.ej))) return false;
  const previas = app.datos.sesiones.filter((s) => s.ejercicios.some((x) => x.ej === it.ej && x.series.some((z) => z.hecha))).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-3);
  if (previas.length < 3) return false;
  const datos = previas.map((s) => { const x = s.ejercicios.find((y) => y.ej === it.ej); const hs = x.series.filter((z) => z.hecha); return { max: Math.max(...hs.map((z) => z.carga ?? 0)), llega: hs.some((z) => (z.reps || 0) >= (x.objetivo?.repMax ?? it.repMax)) }; });
  return datos[0].max > 0 && datos.every((x) => Math.abs(x.max - datos[0].max) < 0.01) && datos.slice(0, -1).every((x) => x.llega);
}
/** Variantes más duras para un ejercicio que ya no puede progresar (al tope de la máquina): mismo patrón y
 *  músculo, que no estén ya en la rutina; primero las de otro material (más peso disponible), a una mano o con peso libre. */
export function masDuros(idEj, rutina = app.datos.rutina) {
  const e0 = ej(idEj);
  const usados = new Set(rutina?.sesiones.flatMap((s) => s.items.map((it) => it.ej)) ?? []);
  const NIV = { principiante: 1, intermedio: 2, avanzado: 3 };
  const niv = (x) => NIV[x.niv] ?? 1;
  const uni = (x) => /una (mano|pierna)|unilateral|a un brazo|a una/i.test(x.n);
  // más duro de verdad: de más nivel, o con carga en otra máquina/material (más peso disponible), o a una mano/pierna
  const duro = (x) => niv(x) > niv(e0) || (x.carga === 'externa' && x.eq !== e0.eq) || (uni(x) && !uni(e0));
  const nota = (x) => (niv(x) - niv(e0)) * 2 + (x.carga === 'externa' ? 2 : 0) + (uni(x) ? 1 : 0);
  return alternativasDe(idEj, app.datos.perfil?.molestias ?? []).map(ej)
    .filter((x) => x && !usados.has(x.id) && x.tipo === e0.tipo && !esMovilidad(x) && duro(x))
    .sort((a, b) => nota(b) - nota(a)).slice(0, 3).map((x) => x.id);
}
/** Recalcula la propuesta de un ejercicio (p. ej., al marcar o quitar el tope de la máquina). */
export function propuestaDe(sesionHecha, uid) { return propuestasPara(sesionHecha).find((p) => p.uid === uid); }
export function propuestasPara(sesionHecha) {
  const r = app.datos.rutina;
  const ses = r?.sesiones.find((s) => s.id === sesionHecha.sesionId);
  if (!ses) return [];
  return ses.items.filter((it) => !esMovilidad(ej(it.ej))).map((it) => {
    const hecho = sesionHecha.ejercicios.find((x) => x.uid === it.uid) ?? sesionHecha.ejercicios.find((x) => x.ej === it.ej);
    let tope = app.datos.topes?.[it.ej] ?? null;
    // si hoy moviste más que ese «máximo» (otra máquina), no era el máximo
    if (tope != null && hecho?.series.some((z) => z.hecha && (z.carga ?? 0) > tope + 0.01)) tope = null;
    let { prop, motivo, sube, cambiar } = proponerSiguiente(it, hecho, app.datos.ajustes, tope);
    // tras una carrera dura, en pierna no llegar es lo esperable: mismos pesos y sin sospechas de estancamiento
    const fatiga = sesionHecha.trasCarrera && (ej(it.ej)?.gp || []).includes('piernas');
    if (fatiga && !sube) motivo += ` Venías de ${sesionHecha.trasCarrera.nombre.toLowerCase()}: con las piernas cargadas es normal no llegar; no cuenta como bajón.`;
    return { uid: it.uid, ej: it.ej, prop: { ...prop }, motivo, sube, cambiar, tope, sospechaTope: !tope && !fatiga && sospechaTope(it, hecho), bw: usaPesoCorporal(ej(it.ej)),
      masDuros: cambiar ? masDuros(it.ej, r) : [] };
  });
}
