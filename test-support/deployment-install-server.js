import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const port = Number(process.env.PORT);
const server = http.createServer(async (request, response) => {
  if (request.url === "/api/status") {
    const index = await fs.readFile(path.join(process.cwd(), "dist", "index.html"), "utf8");
    response.writeHead(index.includes("FAIL_HEALTH") ? 503 : 200, { "content-type": "application/json" });
    response.end(JSON.stringify({ configured: true }));
    return;
  }
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(await fs.readFile(path.join(process.cwd(), "dist", "index.html"), "utf8"));
});
server.listen(port, "127.0.0.1");
process.once("SIGTERM", () => server.close(() => process.exit(0)));
