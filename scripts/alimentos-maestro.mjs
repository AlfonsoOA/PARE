// Alimentos maestro: aplica los Excel subidos a datos/alimentos/entrada/ sobre la lista de alimentos de
// datos/catalogo_pare.json (y los precios de datos/precios_alimentos.json) y deja la copia al día en
// datos/alimentos/alimentos_maestro.xlsx, ordenada por tipo y, dentro de cada tipo, por orden alfabético.
// Si algo no cuadra, no cambia nada y sale con error (diciendo la fila y qué falta).
//   node scripts/alimentos-maestro.mjs            → procesa la carpeta de entrada
//   node scripts/alimentos-maestro.mjs --exportar → solo regenera alimentos_maestro.xlsx
import { readFileSync, writeFileSync, readdirSync, existsSync, unlinkSync, mkdirSync } from 'node:fs';
import { leerXlsx } from '../src/lib/xlsx.js';
import { crearXlsx } from '../src/lib/xlsxEscribir.js';

const ENTRADA = 'datos/alimentos/entrada', MAESTRO = 'datos/alimentos/alimentos_maestro.xlsx';
const CATALOGO = 'datos/catalogo_pare.json', PRECIOS = 'datos/precios_alimentos.json';
const cat = JSON.parse(readFileSync(CATALOGO, 'utf8'));
const prec = JSON.parse(readFileSync(PRECIOS, 'utf8'));

export const TIPOS = ['Carne', 'Embutidos y fiambres', 'Pescado y marisco', 'Huevos', 'Lácteos y quesos', 'Bebidas vegetales', 'Productos proteicos',
  'Cereales, pan y pasta', 'Patata y tubérculos', 'Legumbres y soja', 'Frutas', 'Verduras y hortalizas', 'Frutos secos y semillas', 'Aceites y grasas',
  'Salsas y condimentos', 'Especias y hierbas', 'Dulces, bollería y edulcorantes', 'Aperitivos y snacks', 'Bebidas', 'Platos preparados', 'Suplementos'];
// «Cuenta como» en la dieta: a qué ración se apunta el alimento
const CUENTA = [['P', 'Proteína'], ['HC', 'Hidratos'], ['G', 'Grasa'], ['fruta', 'Fruta'], ['lacteo', 'Lácteo'], ['verdura', 'Verdura'], ['libre', 'Libre'], ['no_cuenta', 'No cuenta']];
const ESTADOS = [['crudo', 'Crudo'], ['cocinado', 'Cocinado'], ['seco', 'Seco (en crudo)'], ['listo', 'Listo para tomar']];
const ALERGENOS = ['gluten', 'crustaceos', 'huevo', 'pescado', 'cacahuete', 'soja', 'leche', 'frutos_cascara', 'apio', 'mostaza', 'sesamo', 'sulfitos', 'altramuces', 'moluscos'];
const DIETAS = ['Omnívora', 'Vegetariana', 'Vegana'];

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const txt = (v) => (v == null ? '' : String(v).trim());
const num = (v) => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
const etiquetaDe = (lista, v) => lista.find(([k]) => k === v)?.[1] ?? v ?? '';
const claveDe = (lista, t) => { const n = norm(t); return lista.find(([k, l]) => norm(k) === n || norm(l) === n || (n.length >= 3 && norm(l).startsWith(n)))?.[0] ?? null; };
const dietaDe = (a) => (a.etiquetas || []).includes('vegano') ? 'Vegana' : (a.etiquetas || []).includes('vegetariano') ? 'Vegetariana' : 'Omnívora';
// grupo interno de la app a partir de «cuenta como» y del tipo
function grupoDe(cc, tipo) {
  if (tipo === 'Suplementos') return 'suplemento';
  if (tipo === 'Productos proteicos') return 'producto_proteico';
  return { P: 'proteina', HC: 'hidratos', G: 'grasa', fruta: 'fruta', lacteo: 'lacteo', verdura: 'verdura' }[cc]
    ?? (tipo === 'Bebidas' ? 'bebida' : tipo === 'Dulces, bollería y edulcorantes' ? 'dulce' : 'condimento');
}

const CAB = ['ID', 'Tipo', 'Nombre', 'kcal', 'Proteína (g)', 'Hidratos (g)', 'Azúcares (g)', 'Fibra (g)', 'Grasa (g)', 'Saturada (g)', 'Sal (g)',
  'Cuenta como', 'Estado', 'Ración (g)', 'Medida casera', 'g por medida', 'Dieta', 'Alérgenos', 'Precio (€/kg)', 'Fuente', 'Notas', 'Borrar'];
const INSTRUCCIONES = [
  'PARE · Alimentos maestro (la lista que usan todas las recetas)',
  '',
  'Cómo se usa: edita la hoja «Alimentos» y sube el archivo a datos/alimentos/entrada en GitHub (Add file → Upload files). Al publicarse, la lista se actualiza,',
  'las recetas que esperaban ese alimento se enlazan solas y este archivo (datos/alimentos/alimentos_maestro.xlsx) se regenera ordenado.',
  '',
  'Todas las cifras son por 100 g (o 100 ml) del alimento tal como se pesa: crudo, cocinado, seco o listo, según la columna «Estado».',
  '· Alimento nuevo: añade una fila al final con el ID vacío. Obligatorio: Tipo, Nombre, kcal, Proteína, Hidratos y Grasa. Lo demás, si lo sabes.',
  '· Corregir uno: cambia los valores de su fila sin tocar el ID.',
  '· Quitar uno: pon «sí» en «Borrar». No se borra del todo: deja de salir, y las recetas que lo usen te avisarán.',
  '· El nombre no debe llevar paréntesis: en las recetas, lo que va entre paréntesis es la nota («30 g Tocino de cerdo (en tiras)»).',
  '· Cuenta como: Proteína, Hidratos o Grasa (a qué ración se apunta en la dieta), Fruta, Lácteo, Verdura, Libre (especias, café…) o No cuenta. Si lo dejas vacío, se deduce del macro que más calorías aporta.',
  '· Ración: lo que se toma de una vez (g). Medida casera y g por medida: «1 rebanada» y 40, por ejemplo.',
  '· Alérgenos: separados por comas: gluten, leche, huevo, pescado, crustaceos, moluscos, frutos_cascara, cacahuete, soja, sesamo, apio, mostaza, sulfitos, altramuces.',
  '· Fuente: de dónde salen los datos. Preferencia: la etiqueta del producto; si no, USDA FoodData Central o BEDCA (base de datos española).',
  '· Comprobación: si kcal no cuadra con 4·proteína + 4·hidratos + 9·grasa (+2·fibra) por más de un 20 %, el archivo se rechaza con el aviso de la fila.',
];

const alimentos = cat.alimentos;
const porId = new Map(alimentos.map((a) => [a.id_alimento, a]));
const filaDe = (a) => [a.id_alimento, a.tipo ?? '', a.nombre_es, a.kcal_100g, a.proteina_100g, a.hidratos_100g, a.azucares_100g, a.fibra_100g, a.grasa_100g,
  a.grasa_saturada_100g, a.sal_100g, etiquetaDe(CUENTA, a.cuenta_como), etiquetaDe(ESTADOS, a.estado), a.racion_g, a.medida_casera ?? '', a.g_medida,
  dietaDe(a), (a.alergenos || []).join(', '), prec.precios[a.id_alimento] ?? null, a.fuente ?? '', a.notas ?? '', ''];

async function exportar() {
  mkdirSync('datos/alimentos', { recursive: true });
  const orden = (t) => { const i = TIPOS.indexOf(t); return i < 0 ? 99 : i; };
  const activos = alimentos.filter((a) => a.activo === 'SI').sort((a, b) => orden(a.tipo) - orden(b.tipo) || a.nombre_es.localeCompare(b.nombre_es, 'es'));
  const lista = (l) => `"${l.join(',')}"`;
  const hojas = [
    { nombre: 'Instrucciones', filas: INSTRUCCIONES.map((l) => [l]), anchos: [150], cabecera: false },
    { nombre: 'Alimentos', filas: [CAB, ...activos.map(filaDe)], anchos: [9, 22, 46, 7, 9, 9, 9, 8, 8, 9, 7, 12, 14, 9, 18, 9, 12, 24, 9, 40, 50, 7],
      desplegables: [{ rango: 'B2:B3000', lista: 'Tipos!$A$2:$A$40' }, { rango: 'L2:L3000', lista: lista(CUENTA.map(([, l]) => l)) },
        { rango: 'M2:M3000', lista: lista(ESTADOS.map(([, l]) => l)) }, { rango: 'Q2:Q3000', lista: lista(DIETAS) }, { rango: 'V2:V3000', lista: '"sí,no"' }] },
    { nombre: 'Tipos', filas: [['Tipo'], ...TIPOS.map((t) => [t])], anchos: [30] },
  ];
  // Alimentos que alguna receta del recetario usa y aún no están en la lista: los que conviene añadir
  const pedidos = new Map();
  if (existsSync('datos/recetas.json')) for (const r of JSON.parse(readFileSync('datos/recetas.json', 'utf8')).recetas) {
    if (r.activo !== 'SI') continue;
    for (const p of r.pendientes || []) { const k = norm(p.nombre); if (!pedidos.has(k)) pedidos.set(k, { n: p.nombre, r: [] }); pedidos.get(k).r.push(r.nombre_es); }
  }
  if (pedidos.size) hojas.splice(1, 0, { nombre: 'Pedidos por recetas', filas: [['Alimento que falta (cópialo tal cual en «Alimentos»)', 'Recetas que lo usan'], ...[...pedidos.values()].map((x) => [x.n, x.r.join('; ')])], anchos: [50, 90] });
  writeFileSync(MAESTRO, Buffer.from(await crearXlsx(hojas, 1).arrayBuffer()));
}

const errores = [], resumen = { nuevos: [], actualizados: [], retirados: [] };
function siguienteId() {
  const n = Math.max(0, ...alimentos.map((a) => +a.id_alimento.replace(/\D/g, '') || 0)) + 1;
  return `AL${String(n).padStart(4, '0')}`;
}

async function procesar(archivo) {
  const { hojas } = await leerXlsx(readFileSync(archivo).buffer.slice(0));
  let h = null, filas = null;
  for (const [n, fs] of Object.entries(hojas)) {
    if (/instruc|tipos/i.test(n)) continue;
    const i = fs.findIndex((f) => (f || []).map(norm).includes('nombre') && (f || []).map(norm).includes('kcal'));
    if (i >= 0) { h = fs[i].map(norm); filas = fs.slice(i + 1).map((f, k) => ({ f, fila: i + k + 2 })); break; }
  }
  if (!h) { errores.push(`${archivo}: no encuentro la hoja «Alimentos» (con las columnas Nombre y kcal). Usa alimentos_maestro.xlsx.`); return; }
  const col = (...ns) => h.findIndex((x) => ns.some((n) => x.startsWith(norm(n))));
  const c = { id: col('id'), tipo: col('tipo'), n: col('nombre'), kcal: col('kcal'), p: col('proteina'), hc: col('hidratos'), az: col('azucar'), fib: col('fibra'),
    g: col('grasa'), sat: col('saturada'), sal: col('sal'), cc: col('cuenta'), est: col('estado'), rac: col('racion'), med: col('medida'), gm: col('g por'),
    dieta: col('dieta'), al: col('alergeno'), precio: col('precio'), fuente: col('fuente'), notas: col('notas'), borrar: col('borrar') };
  const v = (f, k) => (c[k] >= 0 ? f[c[k]] : null);
  for (const { f, fila } of filas) {
    const nombre = txt(v(f, 'n'));
    if (!nombre) continue;
    const donde = `fila ${fila} («${nombre}»)`;
    const id = txt(v(f, 'id')).toUpperCase();
    let a = (id && porId.get(id)) || alimentos.find((x) => norm(x.nombre_es) === norm(nombre));
    if (/^(s|si|x|1|true)/i.test(norm(v(f, 'borrar')))) { if (a && a.activo === 'SI') { a.activo = 'NO'; resumen.retirados.push(a.nombre_es); } continue; }
    if (/[()]/.test(nombre) && !a) { errores.push(`${donde}: quita los paréntesis del nombre (en las recetas, lo que va entre paréntesis es la nota). Por ejemplo: «${nombre.replace(/\s*\(([^)]*)\)/g, ', $1')}».`); continue; }
    const tipo = TIPOS.find((t) => norm(t) === norm(v(f, 'tipo'))) ?? TIPOS.find((t) => norm(v(f, 'tipo')).length >= 4 && norm(t).startsWith(norm(v(f, 'tipo'))));
    if (!tipo) { errores.push(`${donde}: falta el tipo o no es uno de la hoja «Tipos» (${TIPOS.join(', ')}).`); continue; }
    const m = { kcal: num(v(f, 'kcal')), p: num(v(f, 'p')), hc: num(v(f, 'hc')), g: num(v(f, 'g')) };
    const faltan = [['kcal', 'kcal'], ['p', 'proteína'], ['hc', 'hidratos'], ['g', 'grasa']].filter(([k]) => m[k] == null).map(([, t]) => t);
    if (faltan.length) { errores.push(`${donde}: faltan ${faltan.join(', ')} (por 100 g). Pon 0 si no tiene.`); continue; }
    const fib = num(v(f, 'fib')) ?? 0;
    // hidratos sin la fibra (etiqueta europea) o con ella (USDA): vale cualquiera de las dos lecturas
    const calcUE = 4 * m.p + 4 * m.hc + 9 * m.g + 2 * fib, calcUS = 4 * m.p + 4 * Math.max(0, m.hc - fib) + 9 * m.g + 2 * fib;
    const lejos = (x) => Math.abs(x - m.kcal) / m.kcal > 0.2 && Math.abs(x - m.kcal) > 25;
    const calc = calcUE;
    if (!['Bebidas', 'Dulces, bollería y edulcorantes'].includes(tipo) && m.kcal > 20 && lejos(calcUE) && lejos(calcUS)) {
      errores.push(`${donde}: las kcal (${m.kcal}) no cuadran con los macros (salen unas ${Math.round(calc)}). Revisa si alguna cifra no es por 100 g.`); continue;
    }
    let cc = claveDe(CUENTA, v(f, 'cc'));
    if (!cc) cc = tipo === 'Verduras y hortalizas' ? 'verdura' : tipo === 'Frutas' ? 'fruta' : (tipo === 'Especias y hierbas' || tipo === 'Bebidas' || m.kcal < 25) ? 'libre'
      : [['P', 4 * m.p], ['HC', 4 * m.hc], ['G', 9 * m.g]].sort((x, y) => y[1] - x[1])[0][0];
    const alerg = txt(v(f, 'al')).split(/[,;]+/).map((x) => norm(x).replace(/\s+/g, '_').replace(/^frutos_secos$/, 'frutos_cascara')).filter(Boolean);
    const malos = alerg.filter((x) => !ALERGENOS.includes(x));
    if (malos.length) { errores.push(`${donde}: alérgeno desconocido «${malos.join('», «')}». Usa: ${ALERGENOS.join(', ')}.`); continue; }
    const dieta = norm(v(f, 'dieta'));
    const etiquetas = [...(dieta.startsWith('vegan') ? ['vegano', 'vegetariano'] : dieta.startsWith('vegeta') ? ['vegetariano'] : []),
      ...(alerg.includes('gluten') ? [] : ['sin_gluten']), ...(alerg.includes('leche') ? [] : ['sin_lactosa'])];
    const datos = {
      nombre_es: nombre, tipo, grupo: a && a.cuenta_como === cc && a.tipo === tipo ? a.grupo : grupoDe(cc, tipo), cuenta_como: cc,
      estado: claveDe(ESTADOS, v(f, 'est')) ?? a?.estado ?? 'listo',
      kcal_100g: m.kcal, proteina_100g: m.p, hidratos_100g: m.hc, azucares_100g: num(v(f, 'az')), fibra_100g: num(v(f, 'fib')), grasa_100g: m.g,
      grasa_saturada_100g: num(v(f, 'sat')), sal_100g: num(v(f, 'sal')), racion_g: num(v(f, 'rac')) ?? (a ? a.racion_g : 100),
      medida_casera: txt(v(f, 'med')) || null, g_medida: num(v(f, 'gm')), alergenos: alerg.sort(), etiquetas,
      fuente: txt(v(f, 'fuente')) || a?.fuente || 'Sin indicar', notas: txt(v(f, 'notas')) || null, activo: 'SI',
    };
    const precio = num(v(f, 'precio'));
    if (a) {
      const antes = JSON.stringify(filaDe(a)), hubo = a.activo;
      const viejo = { ...a };
      Object.assign(a, datos);
      if (precio != null) prec.precios[a.id_alimento] = precio;
      if (JSON.stringify(filaDe(a)) !== antes || hubo !== 'SI') resumen.actualizados.push(a.nombre_es);
      else Object.assign(a, viejo);
    } else {
      a = { id_alimento: siguienteId(), nombre_en: null, ...datos, id_fuente: null };
      alimentos.push(a); porId.set(a.id_alimento, a);
      if (precio != null) prec.precios[a.id_alimento] = precio;
      resumen.nuevos.push(`${a.id_alimento} ${a.nombre_es}`);
    }
  }
}

const soloExportar = process.argv.includes('--exportar');
const archivos = !soloExportar && existsSync(ENTRADA) ? readdirSync(ENTRADA).filter((f) => /\.xlsx$/i.test(f)).sort().map((f) => `${ENTRADA}/${f}`) : [];
for (const a of archivos) await procesar(a);
if (errores.length) {
  console.error(`\n✗ No se ha cambiado ningún alimento. Corrige esto en el Excel y vuelve a subirlo:\n\n- ${errores.join('\n- ')}\n`);
  process.exit(1);
}
if (archivos.length) {
  writeFileSync(CATALOGO, JSON.stringify(cat, null, 1));
  writeFileSync(PRECIOS, JSON.stringify(prec, null, 1));
}
await exportar();
for (const a of archivos) unlinkSync(a);
console.log(archivos.length ? `Alimentos: ${resumen.nuevos.length} nuevos, ${resumen.actualizados.length} actualizados, ${resumen.retirados.length} retirados.` +
  [['Nuevos', resumen.nuevos], ['Actualizados', resumen.actualizados], ['Retirados', resumen.retirados]].filter(([, l]) => l.length).map(([t, l]) => `\n  ${t}: ${l.join('; ')}`).join('') : 'Alimentos maestro regenerado.');
