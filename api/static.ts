import type { FastifyInstance } from "fastify";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const mime: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".js": "text/javascript",
	".webp": "image/webp",
	".svg": "image/svg+xml",
	".woff2": "font/woff2",
	".txt": "text/plain; charset=utf-8",
};
export function assets(app: FastifyInstance) {
	app.addHook("onRequest", async (_req, reply) => {
		reply
			.header(
				"Content-Security-Policy",
				"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self' https://soroban-testnet.stellar.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
			)
			.header("X-Content-Type-Options", "nosniff")
			.header("X-Frame-Options", "DENY")
			.header("Referrer-Policy", "no-referrer")
			.header("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
	});
	app.get("/*", async (req, reply) => {
		const path = req.url.split("?")[0];
		const file = path === "/" ? "/index.html" : path;
		const type = mime[extname(file)];
		if (!type || !/^\/(assets\/)?[a-zA-Z0-9_.-]+$/.test(file))
			return reply.code(404).send();
		try {
			return reply
				.type(type)
				.send(await readFile(new URL(`../dist${file}`, import.meta.url)));
		} catch {
			return reply.code(404).send();
		}
	});
}
