import http from "node:http";

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/despacho") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      console.log("\n=== LLEGO PEDIDO DE PRUEBA ===");
      console.log(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    });
    return;
  }
  res.writeHead(404);
  res.end("No encontrado");
});

server.listen(3000, "127.0.0.1", () => {
  console.log("Servidor de prueba listo en http://127.0.0.1:3000/despacho");
});
