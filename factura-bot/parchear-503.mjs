import fs from "node:fs";

const ruta = "index.js";
let codigo = fs.readFileSync(ruta, "utf8");

const helper = `async function generarContenidoSeguro(paramsBase, modelosCandidatos = []) {
  const modelosUnicos = [...new Set(modelosCandidatos.filter(Boolean))];
  const listaModelos = modelosUnicos.length > 0 ? modelosUnicos : ["gemini-2.5-flash"];
  let ultimoError = null;

  for (const modelo of listaModelos) {
    for (let intento = 0; intento <= 2; intento++) {
      try {
        return await ai.models.generateContent({
          ...paramsBase,
          model: modelo
        });
      } catch (err) {
        ultimoError = err;
        const msg = \`\${err?.message || ""} \${JSON.stringify(err || {})}\`;
        const es503 =
          err?.status === 503 ||
          err?.code === 503 ||
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("high demand");

        if (!es503) {
          throw err;
        }

        if (intento < 2) {
          await new Promise((r) => setTimeout(r, 700 * (intento + 1)));
        }
      }
    }
  }

  throw ultimoError;
}

`;

if (!codigo.includes("async function generarContenidoSeguro")) {
  const marcador = "async function consultarGemini(sesion, textoUsuario) {";
  if (!codigo.includes(marcador)) {
    throw new Error("No se encontró consultarGemini en index.js");
  }
  codigo = codigo.replace(marcador, helper + marcador);
}

const llamadaAnterior = `      const respuesta = await ai.models.generateContent({
        model: MODELO_GEMINI,
        contents: sesion.historial,
        config: {
          systemInstruction: (((typeof ctx !== "undefined" && ctx && ctx.state && ctx.state.directivaRolIA) ? ctx.state.directivaRolIA + "\\n\\n" : "") + (INSTRUCCIONES_SISTEMA) + "\\n\\n" + (typeof construirReglaMenuIA === "function" ? construirReglaMenuIA() : "")),
          temperature: 0.2
        }
      });`;

const llamadaNueva = `      const respuesta = await generarContenidoSeguro(
        {
          contents: sesion.historial,
          config: {
            systemInstruction: (((typeof ctx !== "undefined" && ctx && ctx.state && ctx.state.directivaRolIA) ? ctx.state.directivaRolIA + "\\n\\n" : "") + (INSTRUCCIONES_SISTEMA) + "\\n\\n" + (typeof construirReglaMenuIA === "function" ? construirReglaMenuIA() : "")),
            temperature: 0.2
          }
        },
        [MODELO_GEMINI, "gemini-2.5-flash", "gemini-2.5-flash-lite"]
      );`;

if (codigo.includes(llamadaAnterior)) {
  codigo = codigo.replace(llamadaAnterior, llamadaNueva);
} else {
  // Reemplazo flexible por si cambia la indentación
  const patron = /const respuesta = await ai\.models\.generateContent\(\{\s*model:\s*MODELO_GEMINI,\s*contents:\s*sesion\.historial,\s*config:\s*\{[\s\S]*?temperature:\s*0\.2\s*\}\s*\}\);/;
  if (!patron.test(codigo)) {
    throw new Error("No se encontró el bloque exacto de generateContent en consultarGemini");
  }
  codigo = codigo.replace(
    patron,
    `const respuesta = await generarContenidoSeguro(
        {
          contents: sesion.historial,
          config: {
            systemInstruction: (((typeof ctx !== "undefined" && ctx && ctx.state && ctx.state.directivaRolIA) ? ctx.state.directivaRolIA + "\\n\\n" : "") + (INSTRUCCIONES_SISTEMA) + "\\n\\n" + (typeof construirReglaMenuIA === "function" ? construirReglaMenuIA() : "")),
            temperature: 0.2
          }
        },
        [MODELO_GEMINI, "gemini-2.5-flash", "gemini-2.5-flash-lite"]
      );`
  );
}

fs.writeFileSync(ruta, codigo, "utf8");
console.log("Parche aplicado correctamente en index.js");
