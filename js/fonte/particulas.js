/* IDEIA 1 (v2) — flocos de ovomaltine de verdade em volta do copo (Three.js)
   Os flocos são recortes das próprias fotos do copo (tex/flocos-*.webp), então têm a
   textura, a cor e o brilho reais. Para parecer fotografia:
   - profundidade de câmera: só os flocos perto do copo ficam nítidos; os de perto da tela
     e os do fundo ficam desfocados (três versões da textura, misturadas no shader)
   - borrão de movimento quando caem rápido ou voam no mergulho
   - poucos flocos, de tamanhos variados, girando devagar e "virando" de leve
   Reagem ao mouse (paralaxe e empurrão) e à rolagem (chuva na montagem, voo no mergulho,
   redemoinho na assinatura). */
import * as THREE from "three";

const hero = document.getElementById("topo");
const palco = hero.querySelector(".palco");
// aparelhos fracos (poucos núcleos ou pouca memória) ficam só com o vídeo
const fraco = (navigator.hardwareConcurrency || 8) < 4 || (navigator.deviceMemory || 8) < 3;
if (!matchMedia("(prefers-reduced-motion: reduce)").matches && !fraco && document.documentElement.classList.contains("cena")) {
  iniciar().catch(() => {});
}

async function iniciar() {
  const cel = innerWidth <= 900;
  const info = await (await fetch("img/flocos/flocos.json")).json();
  const carregar = (n) => new Promise((ok) => new THREE.TextureLoader().load("img/flocos/" + n + ".webp", (t) => { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; ok(t); }));
  const [tN, tD, tM] = await Promise.all(["flocos-nitido", "flocos-desfocado", "flocos-muito-desfocado"].map(carregar));

  const canvas = document.createElement("canvas");
  if (!(canvas.getContext("webgl2") || canvas.getContext("webgl"))) return;
  const camada = document.createElement("canvas");
  camada.className = "particulas";
  camada.setAttribute("aria-hidden", "true");
  Object.assign(camada.style, { position: "absolute", inset: "0", width: "100%", height: "100%", zIndex: "1", pointerEvents: "none", opacity: "0", transition: "opacity 1s" });
  palco.querySelector(".vinheta").after(camada);
  requestAnimationFrame(() => (camada.style.opacity = "1"));

  const renderer = new THREE.WebGLRenderer({ canvas: camada, antialias: true, alpha: true, premultipliedAlpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); // flocos desfocados não precisam de mais
  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  camera.position.set(0, 0, 10);

  // ---------- flocos ----------
  const N = cel ? 20 : 56;
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  geo.instanceCount = N;
  const aCel = new Float32Array(N), aBlur = new Float32Array(N), aLuz = new Float32Array(N), aEstica = new Float32Array(N * 2);
  const aMat = new Float32Array(N * 4), aPos = new Float32Array(N * 3);
  geo.setAttribute("aCel", new THREE.InstancedBufferAttribute(aCel, 1));
  geo.setAttribute("aBlur", new THREE.InstancedBufferAttribute(aBlur, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aLuz", new THREE.InstancedBufferAttribute(aLuz, 1));
  geo.setAttribute("aEstica", new THREE.InstancedBufferAttribute(aEstica, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aRot", new THREE.InstancedBufferAttribute(aMat, 4).setUsage(THREE.DynamicDrawUsage)); // rotação z, virada, tamanho, alfa
  geo.setAttribute("aPos", new THREE.InstancedBufferAttribute(aPos, 3).setUsage(THREE.DynamicDrawUsage));

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tN: { value: tN }, tD: { value: tD }, tM: { value: tM }, uGrade: { value: new THREE.Vector2(info.cols, info.rows) }, uFundo: { value: new THREE.Vector3(0.118, 0.067, 0.078) } },
    vertexShader: `
      attribute float aCel, aBlur, aLuz; attribute vec2 aEstica; attribute vec4 aRot; attribute vec3 aPos;
      uniform vec2 uGrade;
      varying vec2 vUv; varying float vBlur, vLuz, vAlfa, vNevoa;
      void main(){
        vec2 c = vec2(mod(aCel, uGrade.x), floor(aCel / uGrade.x));
        vUv = (c + vec2(uv.x, 1. - uv.y)) / uGrade; vUv.y = 1. - vUv.y;
        vBlur = aBlur; vLuz = aLuz; vAlfa = aRot.w;
        vec2 p = position.xy;
        p.x *= aRot.y;                                   // "virada": o floco gira de lado de leve
        float s = sin(aRot.x), co = cos(aRot.x);
        p = mat2(co, s, -s, co) * p * aRot.z;
        p += aEstica * dot(p, normalize(aEstica + 1e-4)); // borrão de movimento: estica na direção do movimento
        vec4 mv = modelViewMatrix * vec4(aPos, 1.);
        mv.xy += p;                                       // sempre de frente para a câmera
        vNevoa = clamp((-mv.z - 10.) / 9., 0., 1.);       // os do fundo somem na névoa escura
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D tN, tD, tM; uniform vec3 uFundo;
      varying vec2 vUv; varying float vBlur, vLuz, vAlfa, vNevoa;
      void main(){
        vec4 a = texture2D(tN, vUv), b = texture2D(tD, vUv), c = texture2D(tM, vUv);
        vec4 t = vBlur < 1. ? mix(a, b, vBlur) : mix(b, c, vBlur - 1.);
        vec3 cor = t.rgb * vLuz;                          // luz mais baixa que a das fotos (o topo é escuro)
        cor = mix(cor, uFundo, vNevoa * .7);
        gl_FragColor = vec4(cor, t.a * vAlfa);
      }`,
  });
  const malha = new THREE.Mesh(geo, mat); malha.frustumCulled = false; cena.add(malha);

  const P = [];
  for (let i = 0; i < N; i++) {
    aCel[i] = i % info.n;
    aLuz[i] = 0.62 + Math.random() * 0.3;
    P.push({
      x: cel ? (Math.random() - 0.5) * 6 : 2.6 + (Math.random() + Math.random() + Math.random() - 1.5) * 3.2,
      y: (Math.random() - 0.5) * 9, z: -6 + Math.random() * 13,
      s: 0.24 + Math.pow(Math.random(), 2) * 0.5,
      rz: Math.random() * 6.28, vz: (Math.random() - 0.5) * 0.6,
      vira: Math.random() * 6.28, vv: 0.3 + Math.random() * 0.8,
      vy: 0.1 + Math.random() * 0.22, fase: Math.random() * 6.28, ox: 0, oy: 0,
    });
  }

  // ---------- poucas luzinhas de bokeh (como reflexos fora de foco) ----------
  const NB = cel ? 10 : 22, bPos = new Float32Array(NB * 3), bTam = new Float32Array(NB), bBase = [];
  for (let i = 0; i < NB; i++) { bBase.push({ x: (Math.random() - 0.5) * 16, y: (Math.random() - 0.5) * 10, z: 2 + Math.random() * 5, f: Math.random() * 6.28 }); bTam[i] = 40 + Math.random() * 70; }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3));
  bGeo.setAttribute("aTam", new THREE.BufferAttribute(bTam, 1));
  const bokeh = new THREE.Points(bGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uDpr: { value: renderer.getPixelRatio() }, uSome: { value: 1 } },
    vertexShader: "attribute float aTam; uniform float uDpr; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = aTam * uDpr * (4. / -mv.z); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform float uSome; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .38, d) * (.5 + .5*smoothstep(.2,.48,d)); gl_FragColor = vec4(vec3(1., .8, .66), a * .09 * uSome); }",
  }));
  bokeh.frustumCulled = false; cena.add(bokeh);

  // ---------- interação ----------
  const mouse = { x: 0, y: 0, sx: 0, sy: 0, ativo: 0 };
  addEventListener("pointermove", (e) => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = -(e.clientY / innerHeight * 2 - 1); mouse.ativo = 1; }, { passive: true });

  let ultW = 0, ultH = 0;
  function tamanho() {
    const w = palco.clientWidth, h = palco.clientHeight;
    if (w === ultW && h === ultH) return;   // a barra do iPhone dispara "resize" sem mudar o palco
    ultW = w; ultH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener("resize", tamanho); tamanho();

  let visivel = true;
  new IntersectionObserver((e) => { visivel = e[0].isIntersecting; if (visivel) requestAnimationFrame(quadro); }).observe(hero);

  let t0 = performance.now(), avanco = 0, giro = 0, ordem = P.map((_, i) => i);
  const FOCO = 0.3;  // plano nítido: perto do copo

  function quadro(agora) {
    if (!visivel) return;
    const dt = Math.min((agora - t0) / 1000, 0.05); t0 = agora;
    const c = window.cenaTopo || { p: 0, e: 0, t: 0, f: 0 };   // valores do topo (sem ler o CSS)
    const p = c.p, e = c.e, ta = c.t, f = c.f;
    const mergulho = Math.max(0, e - 0.02);

    mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05;
    camera.position.x = mouse.sx * 0.55; camera.position.y = mouse.sy * 0.35;
    camera.lookAt(0, 0, 0);

    const chuva = p > 0.02 && p < 0.98 ? 1.4 : 0;
    const vAvanco = 0.12 + mergulho * 13;
    avanco += dt * vAvanco;
    giro += dt * (0.04 + ta * 1.3 + mergulho * 0.5);
    const mx = mouse.sx * 5 * camera.aspect / 1.6, my = mouse.sy * 3.5;

    // profundidade de cada floco neste quadro (para ordenar do fundo para a frente)
    for (const q of P) q.zz = ((q.z + avanco * (0.5 + q.s * 2) + 6) % 13) - 6;
    ordem.sort((a, b) => P[a].zz - P[b].zz);

    ordem.forEach((idx, k) => {
      const q = P[idx];
      const vy = q.vy * (1 + chuva);
      q.y -= dt * vy;
      if (q.y < -5) q.y = 5;
      const z = q.zz;
      const a = giro * (0.35 + 1.1 / (1 + Math.hypot(q.x - 2.6, q.y)));
      const cx = cel ? 0 : 2.6 * (1 - e);
      const bx = q.x - 2.6 + cx + (cel ? 0 : (q.x - 2.6) * e * 1.2);
      let x = bx * Math.cos(a) - q.y * Math.sin(a), y = bx * Math.sin(a) + q.y * Math.cos(a);
      y += Math.sin(agora / 1000 * 0.6 + q.fase) * 0.07;
      const dx = x - mx, dy = y - my;
      const forca = mouse.ativo * Math.exp(-(dx * dx + dy * dy) / 1.2) * 0.8;
      q.ox += (dx * forca - q.ox) * 0.07; q.oy += (dy * forca - q.oy) * 0.07;
      q.rz += dt * q.vz; q.vira += dt * q.vv;

      // nitidez: profundidade de câmera + borrão quando se move rápido
      const fora = Math.abs(z - FOCO);
      const rapido = Math.min(1, chuva * 0.25 + mergulho * 1.5);
      aBlur[k] = Math.min(2, fora / 2.2 + rapido * 0.6 + (z > 3 ? (z - 3) * 0.6 : 0));
      // borrão de movimento: estica para baixo na chuva, para fora no mergulho
      const ex = mergulho * x * 0.06, ey = -(chuva * 0.12 + mergulho * y * 0.06);
      aEstica[k * 2] = ex; aEstica[k * 2 + 1] = ey;
      const perto = z > 4.5 ? Math.max(0, 1 - (z - 4.5) / 1.5) : 1;
      aMat[k * 4] = q.rz;
      aMat[k * 4 + 1] = 0.55 + 0.45 * Math.abs(Math.cos(q.vira));   // vira de lado de leve
      aMat[k * 4 + 2] = q.s * (1 + Math.max(0, z) * 0.06);
      aMat[k * 4 + 3] = perto * (1 - f) * (z > 3 ? 0.85 : 1);
      aPos[k * 3] = x + q.ox; aPos[k * 3 + 1] = y + q.oy; aPos[k * 3 + 2] = z;
      aCel[k] = idx % info.n; aLuz[k] = 0.74 + (idx % 7) * 0.04;
    });
    for (const n of ["aBlur", "aEstica", "aRot", "aPos", "aCel", "aLuz"]) geo.attributes[n].needsUpdate = true;

    for (let i = 0; i < NB; i++) {
      const b = bBase[i], a = giro * 0.6;
      bPos[i * 3] = b.x * Math.cos(a) - b.y * Math.sin(a) + mouse.sx * 0.3;
      bPos[i * 3 + 1] = b.x * Math.sin(a) + b.y * Math.cos(a) + Math.sin(agora / 1600 + b.f) * 0.2;
      bPos[i * 3 + 2] = b.z;
    }
    bGeo.attributes.position.needsUpdate = true;
    bokeh.material.uniforms.uSome.value = 1 - f;

    renderer.render(cena, camera);
    requestAnimationFrame(quadro);
  }
  requestAnimationFrame(quadro);
}
