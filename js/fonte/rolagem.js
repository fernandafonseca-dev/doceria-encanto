/* Rolagem suave do site (Lenis).
   No Mac/PC, cada clique da rodinha do mouse faz a página "pular" uns 100 px de uma vez;
   com animações ligadas à rolagem, isso vira uma sequência de saltos. Aqui a rolagem
   desliza até o destino, e as animações acompanham sem trancos.
   - Na montagem do copo e no "Por dentro do copo" o deslizar fica ainda mais macio e cada
     clique anda um pouco menos (a pessoa aproveita a animação com calma).
   - O toque no celular e o trackpad continuam com a rolagem nativa do aparelho.
   - Quem pediu "reduzir movimento" no aparelho fica com a rolagem normal.
   Para gerar js/rolagem.js depois de editar:
   npx esbuild js/fonte/rolagem.js --bundle --minify --format=esm --outfile=js/rolagem.js */
import Lenis from "lenis";

// maciez (lerp: quanto menor, mais macio) e distância por clique da rodinha
const NORMAL = { lerp: 0.085, roda: 0.9 };
const ANIMACAO = { lerp: 0.05, roda: 0.72 };

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const lenis = new Lenis({
    lerp: NORMAL.lerp,
    wheelMultiplier: NORMAL.roda,
    smoothWheel: true,
    syncTouch: false,       // toque: rolagem nativa
    anchors: true,          // links do menu (#cardapio etc.) deslizam até a seção (o espaço do cabeçalho vem do CSS)
    autoRaf: true,
  });
  window.rolagemSuave = lenis;

  // trechos com animação: montagem do copo (início do topo) e "Por dentro do copo"
  let trechos = [];
  function mede() {
    const vh = innerHeight, y = scrollY, t = [];
    const topo = document.getElementById("topo");
    if (topo && document.documentElement.classList.contains("cena")) {
      const ini = topo.getBoundingClientRect().top + y;
      t.push([ini - vh * 0.2, ini + (topo.offsetHeight - vh) * ((window.FM_MONTAGEM || 0.55) + 0.04)]);   // até o copo ficar pronto
    }
    const dentro = document.getElementById("por-dentro");
    if (dentro) {
      const ini = dentro.getBoundingClientRect().top + y;
      t.push([ini - vh * 0.4, ini + dentro.offsetHeight - vh * 0.6]);
    }
    trechos = t;
  }
  // 0 = fora, 1 = dentro de um trecho; a transição é gradual (meia tela)
  function peso(y) {
    const rampa = innerHeight * 0.5;
    let m = 0;
    for (const [a, b] of trechos) {
      const w = Math.min(1, Math.max(0, (y - a) / rampa), Math.max(0, (b - y) / rampa));
      m = Math.max(m, w);
    }
    return m;
  }
  function ajusta({ scroll }) {
    const w = peso(scroll);
    lenis.options.lerp = NORMAL.lerp + (ANIMACAO.lerp - NORMAL.lerp) * w;
    if (lenis.virtualScroll) lenis.virtualScroll.options.wheelMultiplier = NORMAL.roda + (ANIMACAO.roda - NORMAL.roda) * w;
  }
  mede();
  addEventListener("resize", mede);
  addEventListener("load", mede);
  lenis.on("scroll", ajusta);
  ajusta({ scroll: scrollY });
}
