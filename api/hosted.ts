import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { verify } from "../web/src/chain.ts";
import { application } from "./app.ts";
import { deployment } from "./config.ts";
import { policy } from "./privacy.ts";
import { refresher } from "./refresh.ts";
import { attestor } from "./soroban.ts";
import { database, type Deployment } from "./store.ts";

const privateHeaders = { "Cache-Control": "private, no-store" };
const empty = (status: number) =>
	new Response(null, { status, headers: privateHeaders });

async function start(env: NodeJS.ProcessEnv, origin: string, n: Deployment) {
	if (!env.DATABASE_URL || env.GAME_NETWORK !== "testnet")
		throw Error("Incomplete hosted configuration");
	const auth = policy(n, env);
	const attest = attestor(n, env);
	await verify(n);
	const pool = database(env.DATABASE_URL, true);
	try {
		// The operator initializes the schema separately. No DDL or background
		// process is required on a cold start.
		await pool.query(
			"SELECT 1 FROM checkpoints, index_runs, web_sessions LIMIT 0",
		);
		const refresh = refresher(pool, n);
		const app = application(origin, { pool, n, auth, attest, refresh });
		await app.ready();
		return { app, refresh };
	} catch (error) {
		await pool.end();
		throw error;
	}
}

function authorized(request: Request, secret?: string) {
	if (!secret || !/^[a-zA-Z0-9_-]{32,128}$/.test(secret)) return false;
	const provided = Buffer.from(request.headers.get("authorization") ?? "");
	const expected = Buffer.from(`Bearer ${secret}`);
	return (
		provided.length === expected.length && timingSafeEqual(provided, expected)
	);
}

export function hosted(env: NodeJS.ProcessEnv, boot = start) {
	let ready: ReturnType<typeof start> | undefined;
	return async function fetch(request: Request): Promise<Response> {
		try {
			const url = new URL(request.url);
			const method = request.method;
			if (method !== "GET" && method !== "POST") return empty(405);
			const daily = url.pathname === "/api/maintenance";
			if (
				daily &&
				(method !== "GET" ||
					!authorized(request, env.CRON_SECRET) ||
					[
						env.AUTH_SECRET,
						env.TESTNET_RECEIPT_SECRET,
						env.CONTACT_KEY,
					].includes(env.CRON_SECRET))
			)
				return empty(403);
			const n = env.VERCEL_ENV === "production" ? deployment(env) : null;
			if (!n)
				return method === "GET" && url.pathname === "/api/config"
					? Response.json(null, { headers: privateHeaders })
					: empty(404);
			if (
				!env.APP_ORIGIN ||
				url.protocol !== "https:" ||
				url.origin !== env.APP_ORIGIN
			)
				return empty(403);
			const headers: Record<string, string> = {};
			for (const name of ["content-type", "cookie", "origin", "x-game"]) {
				const value = request.headers.get(name);
				if (value !== null) headers[name] = value;
			}
			if (
				(headers.origin && headers.origin !== url.origin) ||
				(method === "POST" &&
					(headers.origin !== url.origin || headers["x-game"] !== "1"))
			)
				return empty(403);
			const ip = request.headers.get("x-vercel-forwarded-for") ?? "";
			if (Number(request.headers.get("content-length")) > 8192)
				return empty(413);
			const chunks: Uint8Array[] = [];
			let length = 0;
			if (method === "POST" && request.body) {
				for await (const chunk of request.body) {
					length += chunk.length;
					if (length > 8192) return empty(413);
					chunks.push(chunk);
				}
			}
			const payload = method === "POST" ? Buffer.concat(chunks) : undefined;

			// Coalesce cold starts. Transient RPC or DB outages must be retryable.
			ready ??= boot(env, url.origin, n).catch((error) => {
				ready = undefined;
				throw error;
			});
			const { app, refresh } = await ready;
			if (daily) return empty((await refresh(true)) ? 204 : 503);
			const result = await app.inject({
				method,
				url: url.pathname + url.search,
				headers,
				payload,
				remoteAddress: isIP(ip) ? ip : "127.0.0.1",
			});
			const responseHeaders = new Headers(privateHeaders);
			for (const name of ["content-type", "set-cookie"]) {
				const value = result.headers[name];
				if (value !== undefined)
					for (const v of [value].flat())
						responseHeaders.append(name, String(v));
			}
			return new Response(result.body, {
				headers: responseHeaders,
				status: result.statusCode,
			});
		} catch {
			// Never log the connection URL, credentials, cookies or RPC payloads.
			console.error(
				"Hosted Testnet API unavailable. Check configuration, database and RPC.",
			);
			return empty(503);
		}
	};
}
