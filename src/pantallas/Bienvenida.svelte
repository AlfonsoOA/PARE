<script>
  import BannerInstalar from '../componentes/BannerInstalar.svelte';
  import { app } from '../lib/estado.svelte.js';
  import { abrirArchivo } from '../lib/archivo.js';
  import Logo from '../componentes/Logo.svelte';
  import { instalada } from '../lib/instalar.js';
  let entrada;
  async function elegido(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await abrirArchivo(f);
  }
</script>

<div class="pantalla bienvenida">
  <BannerInstalar />
  <div class="marca">
    <Logo tam={150} />
    <p class="lema">EARN YOUR REWARD</p>
  </div>
  <div class="col">
    <h1>Entrena, come y progresa con cabeza.</h1>
    <p class="sec">Unas pocas preguntas, menos de un minuto, y PARE te monta la rutina y la dieta. Lo afinas cuando quieras; después mandas tú.</p>
  </div>

  <div class="tarjeta">
    <span class="etiqueta">Unidades</span>
    <div class="fila">
      <button class="chip" class:on={app.datos.ajustes.unidades === 'kg'} onclick={() => (app.datos.ajustes.unidades = 'kg')}>Kilos (kg)</button>
      <button class="chip" class:on={app.datos.ajustes.unidades === 'lb'} onclick={() => (app.datos.ajustes.unidades = 'lb')}>Libras (lb)</button>
    </div>
    <p class="sec peq">Idioma: español. La versión en inglés llegará más adelante.</p>
  </div>

  <p class="sec peq privado">Todo se guarda en tu móvil. Solo sale si tú lo envías.</p>

  <button class="boton ancho" onclick={() => (app.vista = { nombre: 'test', rapido: true })}>Empezar</button>
  <button class="boton sec2 ancho" onclick={() => entrada.click()}>Tengo un archivo PARE</button>
  <button class="enlace" style="align-self:center" onclick={() => (app.vista = { nombre: 'guia', acento: 'hoy' })}>¿Cómo funciona? Ver la guía</button>
  {#if !instalada()}<button class="enlace" style="align-self:center" onclick={() => (app.vista = { nombre: 'instalar', acento: 'hoy' })}>Instalarla como app en el móvil</button>{/if}
  <input bind:this={entrada} type="file" accept=".json,.pare,application/json" class="oculto" onchange={elegido} />
</div>

<style>
  .bienvenida { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 28px); justify-content: center; min-height: 100dvh; gap: 18px; }
  .marca { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 12px 0 6px; }
  .lema { font-family: var(--titulos); font-weight: 600; letter-spacing: 0.32em; color: var(--progreso); font-size: 16px; }
  .privado { text-align: center; }
</style>
