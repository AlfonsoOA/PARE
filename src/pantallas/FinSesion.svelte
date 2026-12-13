<script>
  import PorQue from '../componentes/PorQue.svelte';
  import { app, ir, aviso } from '../lib/estado.svelte.js';
  import { ej, GRUPOS, NOMBRE_GRUPO } from '../lib/catalogo.js';
  import { historialEjercicio, novedades, volumenSesionHecha, cargaEfectiva, usaPesoCorporal, incremento } from '../lib/entreno.js';
  import { propuestasPara, propuestaDe, pesoEnFecha, alternarCambioRutina } from '../lib/sesiones.js';
  import { copiaAutomatica } from '../lib/archivo.js';
  import { fmt, fmtMin, fmtNum, mostrar, guardar, ud, fmtReloj } from '../lib/unidades.js';
  import Icono from '../componentes/Icono.svelte';

  let { id } = $props();
  const s = app.datos.sesiones.find((x) => x.id === id);
  const pc = s ? pesoEnFecha(s.fecha) : null;
  const tonelaje = s ? s.ejercicios.reduce((t, x) => t + x.series.filter((z) => z.hecha).reduce((u, z) => u + cargaEfectiva(ej(x.ej), z, pc) * (z.reps || 0), 0), 0) : 0;
  const series = s ? s.ejercicios.reduce((t, x) => t + x.series.filter((z) => z.hecha).length, 0) : 0;
  const vol = s ? volumenSesionHecha(s) : {};
  const logros = s ? s.ejercicios.flatMap((x) => {
    const n = novedades(historialEjercicio(app.datos.sesiones.filter((y) => y.fecha <= s.fecha), x.ej, (f) => pesoEnFecha(f)));
    return n.map((z) => ({ ...z, ej: x.ej }));
  }) : [];
  // Para la próxima: editable (en unidades de pantalla)
  // Si durante la sesión añadiste o quitaste series de la lista, se toma ese número para la rutina (cambio hecho a propósito);
  // una serie que se queda sin marcar no cuenta como quitada. Se avisa y se puede volver a lo de la rutina.
  const deHoy = (p) => s.ejercicios.find((y) => y.uid === p.uid) ?? s.ejercicios.find((y) => y.ej === p.ej);
  let prox = $state(s ? propuestasPara(s).map((p) => {
    const x = deHoy(p);
    const hoy = x?.series.length ?? null, rut = x?.objetivo?.series ?? +p.prop.series;
    const q = { ...p, rutSeries: rut, hoySeries: hoy, cargas: (p.prop.cargas?.length ? p.prop.cargas : [p.prop.carga]).map((c) => mostrar(c) ?? '') };
    if (hoy && hoy !== rut) q.prop = { ...p.prop, series: hoy };
    return q;
  }) : []);
  // una casilla de peso por serie (si se cambia el número de series, se repite el último peso)
  const casillas = (p) => Array.from({ length: Math.max(1, +p.prop.series || 1) }, (_, k) => k);
  const valorSerie = (p, k) => p.cargas[k] ?? p.cargas.at(-1) ?? '';
  // «Me sobraba mucho» (o «me pasé»): mueve todas las series un escalón, para cuando se empezó demasiado bajo o alto
  function escalonTodas(p, signo) {
    const paso = mostrar(incremento(p.ej, app.datos.ajustes)) ?? 0;
    p.cargas = casillas(p).map((k) => { const v = valorSerie(p, k); return v === '' || v == null ? v : String(Math.max(0, Math.round((+v + signo * paso) * 100) / 100)); });
  }
  // Tope de la máquina: marcarlo o quitarlo recalcula la propuesta (sube repeticiones en vez de peso)
  function cambiarTope(p, activo) {
    const d = app.datos;
    d.topes ||= {};
    if (activo) { const x = s.ejercicios.find((y) => y.uid === p.uid) ?? s.ejercicios.find((y) => y.ej === p.ej); d.topes[p.ej] = Math.max(...(x?.series ?? []).filter((z) => z.hecha).map((z) => z.carga ?? 0)); }
    else delete d.topes[p.ej];
    const n = propuestaDe(s, p.uid);
    if (n) Object.assign(p, n, { cargas: (n.prop.cargas?.length ? n.prop.cargas : [n.prop.carga]).map((c) => mostrar(c) ?? '') });
  }
  // Tope a mano: «no subir de X» (p. ej., 300 kg en la prensa aunque hoy movieras 290)
  function fijarTope(p, v) {
    const kg = v === '' || v == null ? null : guardar(v);
    if (!(kg > 0)) return;
    app.datos.topes ||= {};
    app.datos.topes[p.ej] = kg;
    const n = propuestaDe(s, p.uid);
    if (n) Object.assign(p, n, { cargas: (n.prop.cargas?.length ? n.prop.cargas : [n.prop.carga]).map((c) => mostrar(c) ?? '') });
  }
  // «Fui al límite»: la doble progresión sube al llegar al máximo de repeticiones, pero si llegaste temblando,
  // mejor consolidar ese peso una vez más antes de subir
  function alLimite(p) {
    const x = deHoy(p);
    const hechas = (x?.series ?? []).filter((z) => z.hecha);
    if (!hechas.length) return;
    p.cargas = hechas.map((z) => mostrar(z.carga) ?? '');
    p.sube = false; p.limite = true;
    p.motivo = 'Fuiste al límite: la próxima vez, los mismos pesos que hoy. Cuando salgan con 1-2 repeticiones de margen, toca subir.';
  }
  // Al tope y sin más repeticiones que hacer: cambiar el ejercicio de la rutina por uno más duro (empieza sin peso)
  function cambiarPor(p, id) {
    const it = app.datos.rutina?.sesiones.find((y) => y.id === s.sesionId)?.items.find((y) => y.uid === p.uid);
    if (!it) return;
    p.antes = { ej: it.ej, carga: it.carga, cargas: it.cargas };
    it.ej = id; it.carga = null; delete it.cargas;
    p.prop.repMin = Math.min(+p.prop.repMin, 10); p.prop.repMax = Math.max(+p.prop.repMin, Math.min(+p.prop.repMax, 15));
    p.cambiadoPor = id; p.cambiar = false;
    aviso(`Cambiado por ${ej(id)?.n}`);
  }
  function deshacerCambio(p) {
    const it = app.datos.rutina?.sesiones.find((y) => y.id === s.sesionId)?.items.find((y) => y.uid === p.uid);
    if (it && p.antes) Object.assign(it, p.antes);
    p.cambiadoPor = null; p.cambiar = true;
  }
  let nota = $state(s?.nota ?? '');
  let sensacion = $state(s?.sensacion ?? null);

  function guardarTodo() {
    s.nota = nota; s.sensacion = sensacion;
    const ses = app.datos.rutina?.sesiones.find((y) => y.id === s.sesionId);
    if (ses) {
      for (const p of prox) {
        const it = ses.items.find((y) => y.uid === p.uid);
        if (it && p.cambiadoPor && it.ej === p.cambiadoPor) { it.repMin = +p.prop.repMin; it.repMax = +p.prop.repMax; it.series = +p.prop.series; continue; }
        if (!it || it.ej !== p.ej) continue; // deshiciste el cambio de ejercicio: no se le aplica la propuesta
        it.series = +p.prop.series; it.repMin = +p.prop.repMin; it.repMax = +p.prop.repMax;
        it.descanso = +p.prop.descanso;
        const cs = casillas(p).map((k) => valorSerie(p, k)).map((v) => (v === '' || v == null ? null : guardar(v)));
        if (cs.every((c) => c == null)) { it.carga = null; it.cargas = undefined; }
        else { const f = cs.map((c, k) => c ?? cs.slice(0, k).reverse().find((y) => y != null) ?? cs.find((y) => y != null)); it.cargas = f; it.carga = Math.max(...f); }
      }
    }
    aviso(copiaAutomatica() ? 'Guardado, y copia de seguridad en Descargas.' : 'Guardado. Earn your reward.');
    ir('hoy');
  }
</script>

{#if !s}
  <div class="pantalla"><p class="vacio">Sesión no encontrada.</p><button class="boton" onclick={() => ir('hoy')}>Ir a Hoy</button></div>
{:else}
<div class="pantalla">
  <span class="etiqueta acento">Sesión terminada</span>
  <h1>{s.nombre}</h1>

  <div class="tarjeta">
    <div class="fila entre envolver">
      <div><p class="cifra">{fmtMin(s.duracion)}</p><p class="sec peq">estimado {fmtMin(s.estimada)}</p></div>
      <div><p class="cifra">{series}</p><p class="sec peq">series</p></div>
      <div><p class="cifra">{fmtNum(mostrar(tonelaje))}</p><p class="sec peq">{ud()} movidos</p></div>
    </div>
  </div>

  {#if logros.length}
    <div class="tarjeta logros">
      <span class="etiqueta" style="color:var(--progreso)">Récords</span>
      {#each logros as l}
        <p class="fila"><Icono n="trofeo" tam={20} /> <span><b>{ej(l.ej)?.n}:</b> {fmt(usaPesoCorporal(ej(l.ej)) ? l.serie.carga : l.serie.carga)} × {l.serie.reps} — {l.tipo === '1rm' ? 'mejor serie de siempre' : 'récord de repeticiones'}.</span></p>
      {/each}
      <p class="sec peq">Earn your reward.</p>
    </div>
  {/if}

  <div class="tarjeta">
    <span class="etiqueta">Series añadidas a tu semana</span>
    <div class="fila envolver" style="gap:14px">
      {#each GRUPOS.filter((g) => vol[g] > 0) as g}<span class="peq"><b>{NOMBRE_GRUPO[g]}</b> +{fmtNum(vol[g], 1)}</span>{/each}
    </div>
  </div>

  {#if s.cambiosRutina?.length}
    <h2>Cambios en tu rutina</h2>
    <p class="sec peq">Lo que cambiaste hoy en los ejercicios se queda en tu rutina. Si fue solo por hoy, deshazlo aquí.</p>
    <div class="tarjeta col" style="gap:10px">
      {#each s.cambiosRutina as c (c.uid + c.tipo)}
        <div class="fila entre" style="gap:10px;align-items:flex-start">
          <p class="peq" style="margin:0;min-width:0">
            {#if c.tipo === 'sustituido'}{#if !c.deshecho}<b>{ej(c.a)?.n}</b> sustituye a {ej(c.de)?.n}.{:else}Sigue {ej(c.de)?.n} (sin sustituir).{/if}
            {:else if c.tipo === 'anadido'}{#if !c.deshecho}<b>{ej(c.a)?.n}</b>: añadido a la rutina.{:else}{ej(c.a)?.n}: solo por hoy.{/if}
            {:else}{#if !c.deshecho}Hoy no hiciste <b>{ej(c.de)?.n}</b>: sigue en tu rutina.{:else}<b>{ej(c.de)?.n}</b>: quitado de la rutina.{/if}{/if}
          </p>
          <button class="enlace" style="padding:0;flex-shrink:0" onclick={() => alternarCambioRutina(s, c)}>
            {c.tipo === 'quitado' ? (c.deshecho ? 'Volver a ponerlo' : 'Quitarlo de la rutina') : c.deshecho ? 'Rehacer' : 'Deshacer'}
          </button>
        </div>
      {/each}
    </div>
  {/if}

  {#if prox.length}
    <h2>Para la próxima</h2>
    <p class="sec peq">Lo que PARE propone para la próxima vez. Cámbialo aquí si quieres: se guarda en tu rutina.</p>
    {#each prox as p}
      {@const e = ej(p.ej)}
      <div class="tarjeta">
        <div class="fila entre"><b>{e?.n}</b>{#if p.cambiar}<span class="insignia aviso">Cámbialo</span>{:else if p.sube}<span class="insignia bien">Sube</span>{/if}</div>
        <p class="sec peq">{p.motivo}{#if p.tope != null} <PorQue id="tope" />{/if}</p>
        {#if p.cambiar && p.masDuros?.length && !p.cambiadoPor}
          <div class="fila" style="gap:6px;flex-wrap:wrap">{#each p.masDuros as id}<button class="chip" onclick={() => cambiarPor(p, id)}>Cambiar por {ej(id)?.n}</button>{/each}</div>
        {/if}
        {#if p.cambiadoPor}<p class="peq cambio">En tu rutina ya está {ej(p.cambiadoPor)?.n}: la primera vez, busca un peso con el que llegues a {p.prop.repMin}-{p.prop.repMax} repeticiones. <button class="enlace" onclick={() => deshacerCambio(p)}>Deshacer</button></p>{/if}
        {#if !p.bw}
          {#if p.sospechaTope}<p class="peq aviso">Llevas 3 sesiones con el mismo peso aunque te tocaba subir. ¿Es el máximo de la máquina, o el tuyo?</p>{/if}
          <label class="fila tope"><input type="checkbox" checked={p.tope != null} onchange={(ev) => cambiarTope(p, ev.currentTarget.checked)} /> <span class="peq">No subir de este peso (máximo de la máquina o el tuyo)</span></label>
          {#if p.tope != null}<label class="fila tope"><span class="peq">Máximo:</span><input class="kg" type="number" inputmode="decimal" step="0.5" value={mostrar(p.tope)} onchange={(ev) => fijarTope(p, ev.currentTarget.value)} aria-label="Peso máximo" /><span class="peq">{ud()}</span></label>{/if}
        {/if}
        {#if p.hoySeries && p.hoySeries !== p.rutSeries}
          <p class="peq cambio">Hoy pusiste {p.hoySeries} series y tu rutina tenía {p.rutSeries}: {+p.prop.series === p.hoySeries ? 'se guardan las de hoy.' : `se mantienen ${p.prop.series}.`}
            {#if +p.prop.series === p.hoySeries}<button class="enlace" onclick={() => (p.prop.series = p.rutSeries)}>Mantener {p.rutSeries}</button>{:else}<button class="enlace" onclick={() => (p.prop.series = p.hoySeries)}>Usar las de hoy ({p.hoySeries})</button>{/if}</p>
        {/if}
        <div class="rej">
          <label class="campo">Series<input type="number" inputmode="numeric" bind:value={p.prop.series} /></label>
          <label class="campo">Reps mín.<input type="number" inputmode="numeric" bind:value={p.prop.repMin} /></label>
          <label class="campo">Reps máx.<input type="number" inputmode="numeric" bind:value={p.prop.repMax} /></label>
          <label class="campo">Descanso (s)<input type="number" inputmode="numeric" step="15" bind:value={p.prop.descanso} /></label>
        </div>
        <span class="etiqueta">{p.bw ? `Lastre por serie (${ud()})` : `Peso por serie (${ud()})`}</span>
        <div class="series">
          {#each casillas(p) as k}
            <label class="campo">S{k + 1}<input type="number" inputmode="decimal" step="0.25" value={valorSerie(p, k)} oninput={(ev) => (p.cargas[k] = ev.currentTarget.value)} aria-label="Peso de la serie {k + 1}" /></label>
          {/each}
        </div>
        <div class="fila" style="gap:8px;flex-wrap:wrap">
          <button class="chip" onclick={() => escalonTodas(p, 1)}>Me sobraba mucho: subir todas</button>
          <button class="chip" onclick={() => escalonTodas(p, -1)}>Me pasé: bajar todas</button>
          {#if p.sube && !p.limite}<button class="chip" onclick={() => alLimite(p)}>Fui al límite: mismos pesos</button>{/if}
        </div>
      </div>
    {/each}
  {/if}

  <div class="col">
    <span class="etiqueta">¿Qué tal?</span>
    <div class="fila envolver">{#each [[1, 'Fatal'], [2, 'Regular'], [3, 'Bien'], [4, 'Muy bien'], [5, 'Bestial']] as [v, l]}<button class="chip" class:on={sensacion === v} onclick={() => (sensacion = v)}>{l}</button>{/each}</div>
    <textarea placeholder="Nota (opcional)" bind:value={nota} aria-label="Nota de la sesión"></textarea>
  </div>
  <button class="boton ancho" onclick={guardarTodo}>Guardar</button>
</div>
{/if}

<style>
  .rej { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .rej input { text-align: center; padding: 0 6px; }
  .cambio { margin: 0; padding: 8px 10px; border-radius: 10px; background: var(--elevada); }
  .cambio .enlace { padding: 0; margin-left: 4px; }
  .series { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 8px; }
  .series input { text-align: center; padding: 0 6px; }
  .tope { gap: 10px; align-items: center; min-height: 40px; }
  .tope input { width: 22px; height: 22px; flex: none; }
  .tope input.kg { width: 90px; height: 40px; text-align: center; }
  .aviso { color: var(--aviso, #e0a030); }
  .logros { border-color: #5a4a1c; }
  .pantalla { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 28px); }
</style>
