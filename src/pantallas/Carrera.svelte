<script>
  // Apuntar una carrera (rodaje, progresivo, fartlek, series, cuestas, tirada larga) y ver cómo va la parte de resistencia.
  import { app, hoyISO, aviso } from '../lib/estado.svelte.js';
  import { TIPOS_CARRERA, nombreTipo, kcalCarrera, ritmo, fmtRitmo, esDura, guardarCarrera, semanasCarrera, mejoresRitmos, avisosCarrera, completarTiempos, leerParciales, esSenderismo } from '../lib/carrera.js';
  import { fmtNum } from '../lib/unidades.js';
  import Icono from '../componentes/Icono.svelte';
  import PorQue from '../componentes/PorQue.svelte';

  const d = app.datos;
  const vacio = (subtipo) => ({ subtipo, fecha: hoyISO(), min: '', km: '', ritmo: '', parciales: '', desnivel: '', fc: '', rpe: 6, kcalReloj: '', detalle: '', nota: '' });
  let f = $state(vacio('rodaje'));
  let actividad = $state('correr');
  const senda = $derived(actividad === 'senderismo');
  $effect(() => { if (senda) f.subtipo = 'senderismo'; else if (f.subtipo === 'senderismo') f.subtipo = 'rodaje'; });
  // con dos de minutos / km / ritmo, el tercero sale solo
  const t = $derived(completarTiempos(f.min, f.km, f.ritmo));
  const parc = $derived(leerParciales(f.parciales));
  let avisos = $state([]);
  const peso = $derived([...(d.medidas || [])].reverse().find((x) => x.peso > 0)?.peso ?? d.perfil?.test?.peso ?? 70);
  const prev = $derived(kcalCarrera({ ...f, min: t.min, km: t.km }, peso));
  const previos = $derived(avisosCarrera({ ...f, min: t.min, inicio: f.fecha === hoyISO() ? new Date().toISOString() : `${f.fecha}T08:00:00` }));
  const carreras = $derived(d.sesiones.filter((s) => s.tipo === 'carrera').slice().reverse());
  const semanas = $derived(semanasCarrera(8));
  const maxKm = $derived(Math.max(1, ...semanas.map((s) => Math.max(s.km, s.kmSend || 0))));
  const mejores = $derived(mejoresRitmos());
  const fmtNumKm = (x) => fmtNum(x, 2);
  const fmtF = (x) => new Date(`${x}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

  function guardar() {
    if (!(t.min > 0)) { aviso('Pon los minutos (o los km y el ritmo)'); return; }
    const r = guardarCarrera(f);
    avisos = r.avisos;
    aviso(`${senda ? 'Ruta guardada' : 'Carrera guardada'}${r.c.kcal ? ` · ${r.c.kcal} kcal` : ''}`);
    f = vacio(f.subtipo);
  }
  function borrar(c) {
    const i = d.sesiones.findIndex((s) => s.id === c.id);
    if (i >= 0) d.sesiones.splice(i, 1);
  }
</script>

<div class="pantalla">
  <div class="fila"><button class="icono-b" data-atras onclick={() => (app.vista = null)} aria-label="Atrás"><Icono n="atras" /></button><span class="etiqueta">Carrera</span></div>
  <h1>{senda ? 'Apuntar una ruta' : 'Apuntar una carrera'}</h1>
  <div class="fila" style="gap:6px"><button class="chip" class:on={!senda} onclick={() => (actividad = 'correr')}>Correr</button><button class="chip" class:on={senda} onclick={() => (actividad = 'senderismo')}>Senderismo</button></div>
  <p class="sec peq">Para el entrenamiento híbrido: gimnasio más resistencia. Copia los datos del reloj si los tienes; si no, PARE calcula el gasto con tu peso, el ritmo y el desnivel. <PorQue id="hibrido" /></p>

  <div class="tarjeta">
    {#if !senda}
      <span class="etiqueta">Tipo</span>
      <div class="fila" style="gap:6px;flex-wrap:wrap">
        {#each TIPOS_CARRERA as tc}<button class="chip" class:on={f.subtipo === tc.id} onclick={() => (f.subtipo = tc.id)}>{tc.n}</button>{/each}
      </div>
      <p class="sec peq">{TIPOS_CARRERA.find((tc) => tc.id === f.subtipo)?.d}</p>
    {:else}
      <p class="sec peq">Rutas a pie, por camino o montaña. El desnivel cuenta mucho en el gasto: ponlo si lo sabes.</p>
    {/if}
    <div class="rej">
      <label class="campo">Fecha<input type="date" bind:value={f.fecha} max={hoyISO()} /></label>
      <label class="campo">Minutos<input type="number" inputmode="decimal" bind:value={f.min} placeholder="45" /></label>
      <label class="campo">Kilómetros<input type="number" inputmode="decimal" step="0.01" bind:value={f.km} placeholder={t.km && !+f.km ? String(t.km) : 'opcional'} /></label>
      <label class="campo">Ritmo (min:seg /km)<input type="text" inputmode="numeric" bind:value={f.ritmo} placeholder={t.ritmo && !f.ritmo ? fmtRitmo(t.ritmo).replace(' /km', '') : senda ? '12:00' : '5:30'} /></label>
      <label class="campo">Desnivel + (m)<input type="number" inputmode="numeric" bind:value={f.desnivel} placeholder="opcional" /></label>
      <label class="campo">Pulso medio<input type="number" inputmode="numeric" bind:value={f.fc} placeholder="opcional" /></label>
      <label class="campo">kcal del reloj<input type="number" inputmode="numeric" bind:value={f.kcalReloj} placeholder="opcional" /></label>
    </div>
    <label class="campo">Esfuerzo (1 muy suave · 10 a tope): <b>{f.rpe}</b><input type="range" min="1" max="10" bind:value={f.rpe} /></label>
    {#if !senda}
      <label class="campo">Parciales por km (opcional)<input type="text" inputmode="numeric" bind:value={f.parciales} placeholder="5:40 5:31 5:25 5:18 5:09" /></label>
    {/if}
    {#if f.subtipo === 'series' || f.subtipo === 'cuestas' || f.subtipo === 'fartlek' || f.subtipo === 'progresivo'}
      <label class="campo">Cómo fue<input type="text" bind:value={f.detalle} placeholder={f.subtipo === 'series' ? '6 × 800 m a 4:10, rec. 2 min' : f.subtipo === 'cuestas' ? '8 × 150 m al 6 %, bajando al trote' : f.subtipo === 'fartlek' ? '10 × (1 min rápido + 2 min suave)' : 'de 6:00 a 5:00 /km'} /></label>
    {/if}
    <input type="text" bind:value={f.nota} placeholder="Nota (sensaciones, terreno…), opcional" />
    {#if t.min > 0}
      <p class="peq">{#if t.km > 0}{fmtNumKm(t.km)} km en {fmtNum(t.min, 0)} min · ritmo <b>{fmtRitmo(t.ritmo)}</b> ({fmtNum(60 / t.ritmo, 1)} km/h) · {/if}Gasto: <b>{prev.kcal ?? '—'} kcal</b> {prev.fuente === 'reloj' ? '(del reloj)' : '(calculado por PARE)'}{esDura({ ...f, min: t.min }) ? (senda ? ' · ruta dura para las piernas' : ' · carrera dura para las piernas') : ''}</p>
      {#if parc.length}<p class="sec peq">{parc.length} parciales · más rápido {fmtRitmo(Math.min(...parc))} · más lento {fmtRitmo(Math.max(...parc))}{parc.length > 1 ? ` · ${parc.at(-1) < parc[0] ? 'en negativo (acabas más rápido)' : 'acabas más lento'}` : ''}</p>{/if}
    {/if}
    {#each previos as a}<p class="peq aviso-t">{a}</p>{/each}
    <button class="boton ancho" onclick={guardar}>{senda ? 'Guardar ruta' : 'Guardar carrera'}</button>
    <p class="sec peq">El gasto de la carrera no son kcal extra para comer: sirve para que la báscula cuadre con lo que de verdad gastas.</p>
  </div>

  {#each avisos as a}<div class="tarjeta"><p class="peq aviso-t">{a}</p></div>{/each}

  {#if carreras.length}
    <h2>Cómo vas</h2>
    <div class="tarjeta">
      <span class="etiqueta">Kilómetros corriendo por semana{semanas.some((s) => s.kmSend) ? ' (y andando, en gris)' : ''}</span>
      <div class="barras">
        {#each semanas as s}
          <div class="col"><div class="bar" style:height="{Math.round((s.km / maxKm) * 70)}px" title="{fmtNum(s.km, 1)} km"></div>{#if s.kmSend}<div class="bar send" style:height="{Math.round((s.kmSend / maxKm) * 70)}px" title="{fmtNum(s.kmSend, 1)} km andando"></div>{/if}<span class="sec mini">{fmtNum(s.km, 0)}</span><span class="sec mini">{fmtF(s.ini)}</span></div>
        {/each}
      </div>
      <div class="fila" style="gap:14px;flex-wrap:wrap">
        {#each [[5, '5 km'], [10, '10 km'], [21, 'Media']] as [k, l]}
          {#if mejores[k]}<span class="peq">{l}: <b>{fmtRitmo(ritmo(mejores[k]))}</b> <span class="sec">({fmtF(mejores[k].fecha)})</span></span>{/if}
        {/each}
      </div>
      <p class="sec peq">Mejor ritmo en carreras de esa distancia o más: orientativo, para ver si mejoras con el mismo esfuerzo.</p>
    </div>
    <h2>Últimas carreras</h2>
    {#each carreras.slice(0, 15) as c (c.id)}
      <div class="tarjeta">
        <div class="fila entre"><b>{c.nombre}</b><span class="sec peq">{fmtF(c.fecha)}</span></div>
        <span class="peq">{fmtNum(c.min, 0)} min{#if c.km} · {fmtNum(c.km, 2)} km · {fmtRitmo(ritmo(c))}{/if}{#if c.desnivel} · +{c.desnivel} m{/if}{#if c.fc} · {c.fc} ppm{/if}{#if c.kcal} · {c.kcal} kcal{/if}{#if c.rpe} · esfuerzo {c.rpe}/10{/if}</span>
        {#if c.detalle}<span class="sec peq">{c.detalle}</span>{/if}
        {#if c.parciales?.length}<span class="sec peq">Parciales: {c.parciales.map((x) => fmtRitmo(x).replace(' /km', '')).join(' · ')}</span>{/if}
        {#if c.nota}<span class="sec peq">{c.nota}</span>{/if}
        <button class="enlace peq" onclick={() => borrar(c)}>Borrar</button>
      </div>
    {/each}
  {/if}
</div>

<style>
  .rej { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; }
  .barras { display: flex; gap: 6px; align-items: flex-end; min-height: 110px; overflow-x: auto; }
  .col { display: flex; flex-direction: column; align-items: center; gap: 2px; flex: 1; min-width: 34px; }
  .bar { width: 100%; max-width: 28px; background: var(--entrenar); border-radius: 6px 6px 2px 2px; min-height: 2px; }
  .mini { font-size: 0.7rem; }
  .bar.send { background: var(--texto2, #A3A9B3); opacity: 0.6; }
  input[type='range'] { width: 100%; }
</style>
