/* IDEIA 2 — calda líquida de verdade entre as seções (Three.js + shader)
   Substitui as caldas desenhadas (SVG) por um líquido calculado em tempo real:
   os pingos crescem com a rolagem, se juntam como líquido, balançam com a velocidade
   da rolagem, têm brilho de calda e soltam gotas que caem. */
import * as THREE from "three";

const fraco = (navigator.hardwareConcurrency || 8) < 4 || (navigator.deviceMemory || 8) < 3;
if (!matchMedia("(prefers-reduced-motion: reduce)").matches && !fraco) {
  document.querySelectorAll(".calda-choco, .calda-creme").forEach((el, n) => { try { montar(el, n); } catch (e) {} });
}

// cor exata do CSS (sem conversão de espaço de cor), para a calda emendar no fundo da seção
function hex(c) { const n = parseInt(c.slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); }

function montar(el, n) {
  const creme = el.classList.contains("calda-creme");
  const H = 170;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", top: "-1px", left: "0", width: "100%", height: H + "px", pointerEvents: "none" });
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: false });
  // só troca a calda desenhada (SVG) pela líquida se o WebGL funcionou
  el.appendChild(canvas);
  el.querySelector("svg").style.visibility = "hidden";
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const cena = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // pingos: posição x (0..1), espessura, comprimento final e atraso
  const N = 16, gotas = [];
  let semente = n * 97 + 13;
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    const curto = rnd() < 0.35;
    gotas.push(new THREE.Vector4((i + 0.15 + rnd() * 0.7) / N, 6 + rnd() * 6, curto ? 6 + rnd() * 14 : 26 + rnd() * 62, rnd()));
  }

  const u = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 }, uEsc: { value: 1 }, uAtivos: { value: 16 }, uT: { value: 0 }, uProg: { value: 0 }, uVel: { value: 0 },
    uGotas: { value: gotas },
    uFrente: { value: creme ? hex("#f5e4e3") : hex("#28161b") },
    uFundo: { value: creme ? hex("#f3b6c6") : hex("#4a2630") },
    uBrilho: { value: creme ? hex("#ffffff") : hex("#ffc2d4") },
    uForca: { value: creme ? 0.55 : 0.9 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true,
    vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `
      precision highp float;
      uniform vec2 uRes; uniform float uDpr, uEsc, uAtivos, uT, uProg, uVel, uForca;
      uniform vec4 uGotas[${N}];
      uniform vec3 uFrente, uFundo, uBrilho;
      float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
      float cap(vec2 p,vec2 a,vec2 b,float r){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
      // campo do líquido (distância em pixels; negativo = dentro)
      float campo(vec2 p, float extra, float atraso){
        float faixa = p.y - (12. + extra*.08 + 3.*sin(p.x*.012+uT*.8) + 2.*sin(p.x*.031-uT*1.1));
        float d = faixa;
        for(int i=0;i<${N};i++){
          if (float(i) >= uAtivos) break;
          vec4 g = uGotas[i];
          g.x = (floor(g.x * 16.) * 16. / uAtivos + fract(g.x * 16.)) / 16.;  // espalha os pingos ativos pela largura
          g.y *= uEsc; g.z *= uEsc;
          float pr = clamp((uProg - g.w*.3 - atraso)/.5, 0., 1.);
          pr = pr*pr*(3.-2.*pr);
          float x = g.x*uRes.x + sin(uT*1.3+g.w*20.)*uVel*6.;
          float L = 10. + (g.z + extra) * pr * (1. + .06*sin(uT*2.+g.w*9.));
          float r = g.y * (1. + .15*sin(uT*1.7+g.w*30.));
          vec2 ponta = vec2(x + uVel*2.*sin(g.w*7.), L);
          d = smin(d, cap(p, vec2(x,0.), ponta, r*.8), 12.);
          d = smin(d, length(p - ponta) - r*1.05, 6.);          // a gota fica mais gorda na ponta
          // gota que se solta e cai
          float queda = fract(uT*.25 + g.w) ;
          if (g.w > .55 && pr > .95) {
            float y = L + 8. + queda*queda*140.*uEsc*uEsc;   // no celular a gota cai menos (não passa sobre o título)
            d = smin(d, length(p - vec2(x, y)) - r*.7*(1.-queda*.5), 8.*(1.-queda));
          }
        }
        return d;
      }
      void main(){
        vec2 p = vec2(gl_FragCoord.x / uDpr, uRes.y - gl_FragCoord.y / uDpr);
        float dF = campo(p, 0., 0.);
        float dB = campo(p + vec2(9., 0.), 22., -.06);
        float aF = smoothstep(1., -1., dF), aB = smoothstep(1., -1., dB);
        // normal do líquido: perfil de tubo arredondado a partir da distância até a borda
        vec2 e = vec2(1.,0.);
        vec2 gr = vec2(campo(p+e.xy,0.,0.)-dF, campo(p-e.yx,0.,0.)-dF);
        gr = gr / max(length(gr), 1e-3);
        float u = clamp(-dF/8., 0., 1.);
        float k = 1. - u;
        vec3 nrm = normalize(vec3(gr * k, sqrt(max(1. - k*k, 0.)) + .02));
        vec3 luz = normalize(vec3(-.5, .45, .75));
        vec3 meio = normalize(luz + vec3(0.,0.,1.));
        float spec = pow(max(dot(nrm, meio), 0.), 36.) * uForca;
        float difusa = dot(nrm, luz);
        float topo = smoothstep(16., 28., p.y);              // a faixa de cima fica lisa, igual ao fundo da seção
        vec3 cF = uFrente * mix(1., .72 + .55*difusa, topo) + uBrilho * spec * topo;
        vec3 cB = uFundo * (.85 + .2*smoothstep(-6.,0.,dB));
        vec3 c = mix(cB, cF, aF);
        float a = max(aF, aB);
        gl_FragColor = vec4(c, a);
      }`,
  });
  cena.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));

  let ultW = 0;
  function tamanho() {
    const w = el.clientWidth || innerWidth;
    if (w === ultW) return;                 // só a largura importa (a barra do iPhone muda só a altura)
    ultW = w;
    renderer.setSize(w, H, false);
    u.uRes.value.set(w, H);
    u.uDpr.value = renderer.getPixelRatio();
    // tela estreita: menos pingos e menores
    u.uEsc.value = w < 600 ? 0.6 : w < 1000 ? 0.8 : 1;
    u.uAtivos.value = w < 600 ? 9 : w < 1000 ? 12 : 16;
  }
  addEventListener("resize", tamanho); tamanho();

  let visivel = false, ultimoY = scrollY, vel = 0, t0 = performance.now();
  // posição da calda na página: medida ao abrir/redimensionar, não a cada quadro
  let topo = 0;
  const medePos = () => { topo = el.getBoundingClientRect().top + scrollY; };
  medePos(); addEventListener("resize", medePos); addEventListener("load", medePos);
  new ResizeObserver(medePos).observe(document.body);
  new IntersectionObserver((e) => { visivel = e[0].isIntersecting; if (visivel) requestAnimationFrame(quadro); }, { rootMargin: "200px 0px" }).observe(el);
  function quadro(agora) {
    if (!visivel) return;
    const dt = Math.min((agora - t0) / 1000, .05); t0 = agora;
    u.uProg.value = Math.min(Math.max((innerHeight - (topo - scrollY)) / (innerHeight * .75), 0), 1.4);
    const dy = scrollY - ultimoY; ultimoY = scrollY;
    vel += (Math.max(-3, Math.min(3, dy / 12)) - vel) * .08;
    u.uVel.value = vel;
    u.uT.value += dt;
    renderer.render(cena, cam);
    requestAnimationFrame(quadro);
  }
}
