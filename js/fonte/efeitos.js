/* Ponto de entrada dos efeitos 3D (Three.js). Para gerar js/efeitos.js depois de editar:
   npx esbuild js/fonte/efeitos.js --bundle --minify --format=esm --outfile=js/efeitos.js
   (precisa do pacote "three" instalado: npm install three) */
import "./particulas.js";
import "./calda-liquida.js";
