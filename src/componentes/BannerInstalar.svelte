<script>
  // Aviso corto para instalar PARE como app, adaptado a cada móvil (casi nadie lee las instrucciones largas).
  // Se puede cerrar: vuelve a los 3 días y, tras cerrarlo 3 veces, ya no sale.
  import { onMount } from 'svelte';
  import { URL_PARE, puedeInstalar, alCambiar, instalar, instalada, plataforma, navegadorInterno } from '../lib/instalar.js';
  import { contarUnaVez } from '../lib/contador.js';
  import { aviso } from '../lib/estado.svelte.js';
  import Icono from './Icono.svelte';

  const CLAVE = 'pare-banner-instalar';
  const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || { n: 0, hasta: 0 }; } catch { return { n: 0, hasta: 0 }; } };
  let estado = $state(leer());
  let prompt = $state(puedeInstalar());
  const pl = plataforma();
  const interno = navegadorInterno();
  const ver = $derived(!instalada() && estado.n < 3 && Date.now() > estado.hasta && pl !== 'otro');
  onMount(() => alCambiar(() => (prompt = puedeInstalar())));
  $effect(() => { if (ver) contarUnaVez('aviso-instalar'); });

  function cerrar() {
    estado = { n: estado.n + 1, hasta: Date.now() + 3 * 864e5 };
    try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* sin almacenamiento */ }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(URL_PARE); aviso('Enlace copiado: pégalo en ' + (pl === 'ios' ? 'Safari' : 'Chrome')); }
    catch { aviso(URL_PARE); }
  }
  async function instalarYa() { if (await instalar()) aviso('PARE instalada: ya la tienes en la pantalla de inicio'); }
</script>

{#if ver}
  <div class="banner">
    <div class="fila entre"><b>Tenla como app</b><button class="x" onclick={cerrar} aria-label="Cerrar">×</button></div>
    {#if interno}
      <p>Estás dentro de otra app (WhatsApp, QR…). Ábrela en <b>{pl === 'ios' ? 'Safari' : 'Chrome'}</b> para instalarla.</p>
      <button class="boton ancho" onclick={copiar}>Copiar el enlace</button>
    {:else if prompt}
      <p>Un toque y la tienes en la pantalla de inicio, a pantalla completa y sin conexión.</p>
      <button class="boton ancho" onclick={instalarYa}>Instalar PARE</button>
    {:else if pl === 'ios'}
      <p class="paso">Toca <span class="ico"><Icono n="compartir" tam={18} /></span> abajo y elige <b>«Añadir a pantalla de inicio»</b>.</p>
      <div class="flecha" aria-hidden="true">↓</div>
    {:else}
      <p class="paso">Toca <b>⋮</b> arriba a la derecha y elige <b>«Instalar aplicación»</b>.</p>
    {/if}
  </div>
{/if}

<style>
  .banner { background: var(--sup); border: 2px solid var(--acento, var(--hoy)); border-radius: 18px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
  .banner p { margin: 0; }
  .x { background: none; border: 0; color: var(--texto2); font-size: 1.5rem; line-height: 1; padding: 0 4px; cursor: pointer; }
  .ico { display: inline-flex; vertical-align: middle; padding: 2px 4px; border: 1px solid var(--borde); border-radius: 6px; }
  .flecha { text-align: center; font-size: 1.6rem; animation: bote 1.2s ease-in-out infinite; color: var(--acento, var(--hoy)); }
  @keyframes bote { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(6px); } }
</style>
