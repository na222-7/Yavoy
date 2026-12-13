import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

const inicioSuelto = codigo.indexOf("const idx = pedidos.findIndex(");
if (inicioSuelto !== -1) {
  const cierreBloque = codigo.indexOf("\n    }\n", inicioSuelto);
  if (cierreBloque !== -1) {
    codigo = codigo.slice(0, inicioSuelto) + codigo.slice(cierreBloque + 6);
    fs.writeFileSync(ruta, codigo, "utf8");
    console.log("OK: bloque duplicado cortado por posicion exacta");
  }
}
