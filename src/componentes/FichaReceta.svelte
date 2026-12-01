<script>
  import { por100 } from '../lib/recetario.js';
  // Ficha de una receta: ingredientes ajustados a la comida elegida, pasos y botones para anotarla o ponerla en el menú.
  import { app, hoyISO, aviso } from '../lib/estado.svelte.js';
  import { anotar, pautaComida, alimento, aporte, sumar, diaSemana, DIAS_SEMANA, NOMBRE_RACION, objetivoComidaGramos } from '../lib/dieta.js';
  import { cuadrarComida } from '../lib/menu.js';
  import { ajustarReceta, enCasero, momentosDe, MOMENTO_DE_COMIDA, NOMBRE_MOMENTO, recetaApta } from '../lib/recetas.js';
  import { fmtNum } from '../lib/unidades.js';
  import Hoja from './Hoja.svelte';
  import { archivoRecetas, compartir } from '../lib/archivo.js';
  import { compartirRecetaComo } from '../lib/recetaCompartir.js';

  let { receta: r, cerrar, comidaInicial = null } = $props();
  const d = app.datos;
  const comidas = d.dieta?.comidas ?? [];
  const porDefecto = comidaInicial ?? comidas.find((c) => momentosDe(r).includes(MOMENTO_DE_COMIDA[c.id]))?.id ?? comidas.at(-1)?.id ?? null;
  let comida = $state(r.tipo === 'plato' ? porDefecto : porDefecto);
  let base = $state(false); // ver la receta base sin ajustar
  let dia = $state(diaSemana(hoyISO()));
  const c = $derived(comidas.find((x) => x.id === comida));
  const objetivo = $derived(r.tipo === 'plato' && c && !base ? pautaComida(c, hoyISO()) : null);
  // Cantidades: primero por raciones y luego afinadas con los macros reales de cada ingrediente
  const aj = $derived.by(() => {
    const a = ajustarReceta(r, objetivo);
    if (!objetivo || !d.dieta) return a;
    const plato = { tipo: 'plato', items: a.items.map((x) => ({ ...x })) };
    cuadrarComida([plato], objetivoComidaGramos(d.dieta, { raciones: objetivo }));
    return { ...a, items: plato.items };
  });
  const c100 = $derived(por100(r));
  const total = $derived(r.tipo === 'plato' ? sumar(aj.items.map((it) => ({ tipo: 'alimento', aid: it.aid, g: it.g }))) : aporte({ tipo: 'receta', rid: r.id, porciones: 1 }));
  const apta = recetaApta(r, d.perfil);
  const entrada = () => (r.tipo === 'plato' ? { tipo: 'plato', rid: r.id, items: aj.items.map(({ aid, g }) => ({ aid, g })) } : { tipo: 'receta', rid: r.id, porciones: 1 });

  const gusto = $derived(d.gustosRecetas?.[r.id] ?? 0);
  function marcarGusto(v) {
    d.gustosRecetas ||= {};
    if (d.gustosRecetas[r.id] === v) delete d.gustosRecetas[r.id];
    else d.gustosRecetas[r.id] = v;
    aviso(d.gustosRecetas[r.id] === 1 ? 'Saldrá antes en tus recetas y en el menú' : d.gustosRecetas[r.id] === -1 ? 'No te la volverá a proponer' : 'Quitado');
  }
  let borrar = $state(false);
  // Para leerla fuera de PARE (WhatsApp…): con las cantidades que se ven ahora en pantalla
  let enviando = $state(false);
  async function enviarComo(modo) {
    if (enviando) return;
    enviando = true;
    try {
      const para = r.tipo === 'lote' ? `Para ${r.porciones} porciones` : base || !c ? 'Receta base, 1 ración' : `1 ración (ajustada a ${c.nombre.toLowerCase()})`;
      const resumen = `${fmtNum(total.kcal)} kcal · ${fmtNum(total.p)} g proteína · ${fmtNum(total.hc)} g hidratos · ${fmtNum(total.g)} g grasa${r.tipo === 'lote' ? ' por porción' : ''}`;
      const datos = { titulo: r.n, para, tiempo: r.tiempo, resumen, notas: r.notas, pasos: r.pasos || [],
        ingredientes: aj.items.map((it) => ({ n: alimento(it.aid)?.n ?? it.aid, g: it.g, casero: enCasero(it) || '', nota: it.nota || '' })) };
      const res = await compartirRecetaComo(datos, modo);
      if (res === 'copiado') aviso('Receta copiada: pégala en WhatsApp');
      else if (res === 'descargado') aviso('Imagen descargada: mándala por WhatsApp');
    } catch { aviso('No se ha podido compartir la receta'); }
    enviando = false;
  }
  async function compartirReceta() {
    const res = await compartir(archivoRecetas([r]), r.n);
    if (res !== 'cancelado') aviso(res === 'compartido' ? 'Receta enviada' : 'Archivo descargado: mándalo por WhatsApp');
  }
  function borrarReceta() {
    const i = d.recetasPropias.findIndex((x) => x.id === r.id);
    if (i >= 0) d.recetasPropias.splice(i, 1);
    aviso('Receta borrada'); cerrar();
  }
  function anotarHoy() {
    anotar(hoyISO(), { ...entrada(), comida });
    aviso(`Anotada en ${c?.nombre.toLowerCase() ?? 'tu comida'} de hoy`);
    cerrar();
  }
  function alMenu() {
    d.dieta.menu ||= {};
    d.dieta.menu[dia] ||= {};
    // el plato sustituye a lo que hubiera en esa comida; un dulce o un lote se añade
    if (r.tipo === 'plato') d.dieta.menu[dia][comida] = [entrada()];
    else { if (!d.dieta.menu[dia][comida]) d.dieta.menu[dia][comida] = []; d.dieta.menu[dia][comida].push(entrada()); }
    aviso(`En tu menú: ${DIAS_SEMANA[dia].toLowerCase()}, ${c?.nombre.toLowerCase()}`);
    cerrar();
  }
  // «Título: texto» → el título en negrita (Horneado, Punto ideal, Reposo…)
  function tituloPaso(p) {
    const i = p.indexOf(':');
    return i > 0 && i <= 40 && !/\d$/.test(p.slice(0, i)) ? [p.slice(0, i), p.slice(i + 1)] : null;
  }
</script>

<Hoja titulo={r.n} {cerrar}>
  <p class="sec peq">
    {#if r.estilo && r.estilo !== 'casera'}Cocina {r.estilo} · {/if}{#if (r.etq || []).includes('vegano')}Vegana · {:else if (r.etq || []).includes('vegetariano')}Vegetariana · {/if}{#if r.tiempo}{r.tiempo} min{/if}{#if r.coste} · ≈ {fmtNum(r.coste, 2)} € por ración{/if} · {momentosDe(r).map((m) => NOMBRE_MOMENTO[m] ?? m).join(', ')}
  </p>
  <div class="fila" style="gap:6px">
    <button class="chip" class:on={gusto === 1} onclick={() => marcarGusto(1)} aria-pressed={gusto === 1}>Me gusta</button>
    <button class="chip" class:on={gusto === -1} onclick={() => marcarGusto(-1)} aria-pressed={gusto === -1}>No me gusta</button>
  </div>
  {#if !apta}<div class="aviso-l peq"><p>Lleva algo que dijiste que no tomas o no te gusta: {(r.alerg || []).filter((x) => (d.perfil.alergenos || []).includes(x)).join(', ') || 'revisa los ingredientes'}.</p></div>{/if}

  {#if comidas.length}
    <div class="col" style="gap:6px">
      <span class="etiqueta">{r.tipo === 'plato' ? 'Cantidades para' : 'Para'}</span>
      <div class="fila envolver" style="gap:6px">
        {#each comidas as x}<button class="chip" class:on={comida === x.id && !base} onclick={() => { comida = x.id; base = false; }}>{x.nombre}</button>{/each}
        {#if r.tipo === 'plato'}<button class="chip" class:on={base} onclick={() => (base = true)}>Receta base</button>{/if}
      </div>
    </div>
  {/if}

  <div class="tarjeta" style="gap:6px">
    <span class="etiqueta">Ingredientes{r.tipo === 'lote' ? ` (para ${r.porciones} porciones)` : ''}</span>
    {#each aj.items as it}
      {@const a = alimento(it.aid)}
      <div class="fila entre peq" style="gap:10px"><span>{a?.n ?? it.aid}{#if it.nota}<span class="sec ml">· {it.nota}</span>{/if}</span><span class="cant"><b>{fmtNum(it.g)} g</b>{#if enCasero(it)}<span class="sec ml">{enCasero(it)}</span>{/if}</span></div>
    {/each}
    {#each r.pend || [] as x}
      <div class="fila entre peq" style="gap:10px"><span>{x.n}<span class="sec ml">· sin datos aún</span></span><span class="cant"><b>{fmtNum(x.g)} g</b></span></div>
    {/each}
    {#if r.pend?.length}<p class="peq aviso-t">{r.pend.length === 1 ? 'Este ingrediente aún no está' : 'Estos ingredientes aún no están'} en la lista de alimentos de PARE: no cuenta{r.pend.length === 1 ? '' : 'n'} en las kcal ni en los macros hasta que se añada{r.pend.length === 1 ? '' : 'n'}.</p>{/if}
    <p class="sec peq">{fmtNum(total.kcal)} kcal · {fmtNum(total.p)} g proteína · {fmtNum(total.hc)} g hidratos · {fmtNum(total.g)} g grasa{r.tipo === 'lote' ? ' por porción' : ''}</p>
    {#if c100}<p class="sec peq">Por 100 g {c100.cocinado ? 'de lo cocinado' : 'de la mezcla en crudo'}: {fmtNum(c100.kcal)} kcal · {fmtNum(c100.p, 1)} g proteína · {fmtNum(c100.hc, 1)} g hidratos · {fmtNum(c100.g, 1)} g grasa{c100.cocinado ? ` (pesa ${fmtNum(c100.total)} g hecho)` : ''}</p>{/if}
    {#if r.tipo === 'plato' && objetivo}
      <p class="sec peq">Ajustada a tu {c.nombre.toLowerCase()} ({['P', 'HC', 'G'].filter((g) => objetivo[g] > 0).map((g) => `${fmtNum(objetivo[g], 1)} ${NOMBRE_RACION[g].toLowerCase()}`).join(' · ')}): {aj.factor === 1 ? 'una ración de la receta' : `${fmtNum(aj.factor, 2)} veces la receta`}. Las proporciones son las de la receta; cambia solo cuánto plato te sirves.</p>
      {#each Object.entries(aj.faltan) as [g, n]}
        <p class="peq aviso-t">Para completar tu {c.nombre.toLowerCase()}: {fmtNum(n, 1)} {n === 1 ? 'ración' : 'raciones'} de {NOMBRE_RACION[g].toLowerCase()} aparte ({g === 'HC' ? 'pan, arroz, patata o fruta' : (r.etq || []).includes('vegano') ? 'tofu, soja texturizada o un yogur de soja' : 'huevo, atún, pollo o un lácteo proteico'}).</p>
      {/each}
      {#each Object.entries(aj.sobran || {}) as [g, n]}
        <p class="peq sec">Este plato trae unas {fmtNum(n, 1)} {n === 1 ? 'ración' : 'raciones'} de {NOMBRE_RACION[g].toLowerCase()} más de lo que te toca en esta comida: compénsalo en otra del día (menos aceite, una fruta en lugar de un lácteo…) o sírvete algo menos.</p>
      {/each}
    {:else if r.tipo === 'lote'}
      <p class="sec peq">{r.cuenta}</p>
    {/if}
  </div>

  {#if r.pasos?.length}
    <div class="col" style="gap:6px">
      <span class="etiqueta">Protocolo</span>
      <ol class="pasos">{#each r.pasos as p}{@const t = tituloPaso(p)}<li>{#if t}<b>{t[0]}:</b>{t[1]}{:else}{p}{/if}</li>{/each}</ol>
    </div>
  {/if}
  {#if r.notas}<p class="sec peq">{r.notas}</p>{/if}
  {#if r.alerg?.length}<p class="peq">Alérgenos: {r.alerg.join(', ')}</p>{/if}

  <div class="col" style="gap:6px">
    <span class="etiqueta">Enviar la receta (WhatsApp…), con estas cantidades</span>
    <div class="fila" style="gap:8px">
      <button class="boton sec2" style="flex:1" disabled={enviando} onclick={() => enviarComo('texto')}>Como texto</button>
      <button class="boton sec2" style="flex:1" disabled={enviando} onclick={() => enviarComo('imagen')}>Como imagen</button>
    </div>
  </div>

  {#if r.propia}
    <div class="fila" style="gap:8px">
      <button class="boton sec2" style="flex:1" onclick={() => { cerrar(); app.vista = { nombre: 'editorReceta', id: r.id, acento: 'comer' }; }}>Editar</button>
      <button class="boton sec2" style="flex:1" onclick={compartirReceta}>Archivo PARE</button>
      <button class="boton sec2" style="flex:1" onclick={() => (borrar = !borrar)}>Borrar</button>
    </div>
    {#if borrar}<button class="boton peligro ancho" onclick={borrarReceta}>Sí, borrar «{r.n}»</button>{/if}
  {/if}
  {#if comida}
    <button class="boton ancho" onclick={anotarHoy}>Anotar hoy en {c?.nombre.toLowerCase()}</button>
    <div class="col" style="gap:6px">
      <div class="fila envolver" style="gap:4px">{#each DIAS_SEMANA as nombre, i}<button class="chip mini" class:on={dia === i} onclick={() => (dia = i)}>{nombre.slice(0, 3)}</button>{/each}</div>
      <button class="boton sec2 ancho" onclick={alMenu}>Poner en mi menú: {DIAS_SEMANA[dia].toLowerCase()}, {c?.nombre.toLowerCase()}</button>
    </div>
  {/if}
</Hoja>

<style>
  .cant { white-space: nowrap; text-align: right; }
  .ml { margin-left: 5px; }
  .pasos { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 6px; line-height: 1.45; font-size: 15px; }
  .aviso-t { color: var(--aviso); }
  .chip.mini { min-height: 34px; padding: 0 10px; font-size: 13px; }
</style>
