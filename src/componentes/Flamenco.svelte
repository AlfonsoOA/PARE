<script>
  // Flamenco de pecho inflado y patas de alambre: el aviso de los días de pierna. Dibujo propio en SVG.
  let { tam = 120 } = $props();
</script>

<svg viewBox="0 0 160 200" width={tam} height={tam * 1.25} role="img" aria-label="Flamenco con mucho pecho y patas finísimas">
  <!-- patas: una recta hasta el suelo y otra recogida -->
  <g stroke="#e46a8e" stroke-width="2.6" stroke-linecap="round" fill="none">
    <path d="M86 100 L84 140 L88 186" />
    <path d="M78 186 L88 186 L98 184" />
    <path d="M96 100 L104 134 L82 128" />
    <circle cx="84" cy="140" r="2.6" fill="#e46a8e" />
    <circle cx="104" cy="134" r="2.6" fill="#e46a8e" />
  </g>
  <!-- cuerpo: mucho torso -->
  <ellipse cx="92" cy="72" rx="46" ry="33" fill="#f6a3bd" />
  <path d="M74 62 C92 46 124 52 134 72 C122 88 96 92 80 84 C92 80 100 72 74 62 Z" fill="#ec7fa2" />
  <path d="M132 70 L152 62 L146 76 L156 82 L136 82 Z" fill="#ec7fa2" />
  <!-- cuello y cabeza -->
  <path d="M58 64 C40 60 34 44 46 34 C56 26 54 16 46 14" stroke="#f6a3bd" stroke-width="11" fill="none" stroke-linecap="round" />
  <circle cx="44" cy="14" r="10" fill="#f6a3bd" />
  <circle cx="41" cy="11" r="1.8" fill="#222" />
  <path d="M35 14 C26 15 22 22 24 30 C28 24 32 21 36 20 Z" fill="#222" />
  <path d="M35 14 C30 14 28 17 29 20 L36 19 Z" fill="#f9d6e1" />
  <!-- la sombra de la pata que no se entrena -->
  <ellipse cx="88" cy="190" rx="18" ry="3" fill="#000" opacity="0.15" />
</svg>
