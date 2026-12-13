import fs from "node:fs";

const ruta = "index.js";
let codigo = fs.readFileSync(ruta, "utf8");

const nuevoBloquePrecios = String.raw`const PRECIOS_BASE_YVY = [
  { patron: /hamburguesa/i, precio: 16000 },
  { patron: /perro|hot\s*dog/i, precio: 12000 },
  { patron: /papas/i, precio: 7000 },
  { patron: /gaseosa|refresco|coca|cola|jugo|bebida/i, precio: 4500 },
  { patron: /pizza/i, precio: 18000 },
  { patron: /arepa/i, precio: 8000 }
];
const PRECIO_DEFAULT_YVY = 8000;`;

const patronBloque = /const PRECIOS_BASE_YVY\s*=\s*\[[\s\S]*?const PRECIO_DEFAULT_YVY\s*=\s*\d+;/;

if (!patronBloque.test(codigo)) {
  throw new Error("No se encontro PRECIOS_BASE_YVY en index.js");
}

codigo = codigo.replace(patronBloque, nuevoBloquePrecios);
fs.writeFileSync(ruta, codigo, "utf8");
console.log("Precios base actualizados en index.js");
