import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

codigo = codigo.replace(
  /\n\s*\}\s*\n\s*const idx = pedidos\.findIndex\([\s\S]*?actualizado = adjuntarDatosLlaveYVY\(\{[\s\S]*?\}\);\s*\n\s*\}\s*\n/,
  "\n      });\n      return;\n    }\n"
);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: bloque duplicado eliminado");
