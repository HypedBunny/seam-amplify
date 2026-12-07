// The entry that Amplify's Node.js adapter runs: it opens the platform's Postgres, then listens on
// HOST and PORT. Everything it does is in serve.js.

import http from "node:http";
import { openPostgres } from "../../edge/src/storage-pg.js";
import { makeServer } from "./serve.js";

// The one constant of Seam's database lock (any number; the same in every instance).
const LOCK = 7265736;

const storage = await openPostgres({ lockTimeoutMs: 10_000 }); // before listening: see storage-pg.js
const serve = makeServer({
  storage,
  take: () => storage.run("SELECT pg_advisory_lock(?)", LOCK),
  give: () => storage.run("SELECT pg_advisory_unlock(?)", LOCK),
});

const LIMIT = 6 * 1024 * 1024; // the platform refuses a larger request body itself

http
  .createServer(async (req, res) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > LIMIT) throw Object.assign(new Error("too large"), { status: 413 });
        chunks.push(chunk);
      }
      const url = new URL(req.url, `https://${req.headers["x-forwarded-host"] ?? req.headers.host}`);
      const answer = await serve(req.method, url, req.headers, chunks.length ? Buffer.concat(chunks) : undefined);
      const headers = {};
      for (const [name, value] of answer.headers) {
        if (name.toLowerCase() === "set-cookie") continue;
        headers[name] = value;
      }
      const cookies = answer.headers.getSetCookie();
      if (cookies.length) headers["set-cookie"] = cookies;
      res.writeHead(answer.status, headers);
      res.end(Buffer.from(await answer.arrayBuffer()));
    } catch (error) {
      console.error(`Seam: a request failed: ${error?.name}: ${error?.code ?? ""}`);
      if (!res.headersSent) res.writeHead(error?.status ?? 500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(error?.status === 413 ? "Too large." : "Something went wrong.");
    }
  })
  .listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? "127.0.0.1");
