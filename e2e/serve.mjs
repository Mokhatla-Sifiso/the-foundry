import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PUBLIC_PORT = 4173;
const SITE_PORT = 4174;

const settings = readdirSync(".").filter(
  (name) => name.toLowerCase().startsWith(".env") && name !== ".env.example",
);
if (settings.length > 0) {
  throw new Error(`The browser tests run without settings. Move away: ${settings.join(", ")}`);
}

function certificate() {
  const folder = mkdtempSync(join(tmpdir(), "browser-tests-"));
  const key = join(folder, "key.pem");
  const cert = join(folder, "cert.pem");
  const options = "req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost".split(" ");
  execFileSync("openssl", [...options, "-keyout", key, "-out", cert], { stdio: "ignore" });
  const pair = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(folder, { recursive: true });
  return pair;
}

const tls = certificate();

const site = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", String(SITE_PORT)],
  { env: { PATH: process.env.PATH, HOME: process.env.HOME }, stdio: "inherit" },
);
site.on("exit", (code) => process.exit(code ?? 1));

const front = createServer(tls, (incoming, outgoing) => {
  const { url: path, method, headers } = incoming;
  const forward = request(
    { host: "localhost", port: SITE_PORT, path, method, headers },
    (answer) => {
      outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(outgoing);
    },
  );
  forward.on("error", () => {
    if (!outgoing.headersSent) outgoing.writeHead(502);
    outgoing.end();
  });
  incoming.pipe(forward);
});
front.listen(PUBLIC_PORT, "localhost");

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    site.kill();
    process.exit(0);
  });
}
