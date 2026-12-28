import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { finished } from "node:stream/promises";
import { verify } from "../web/src/chain.ts";
import { application } from "./app.ts";
import { deployment } from "./config.ts";
import { policy } from "./privacy.ts";
import { refresher } from "./refresh.ts";
import { attestor } from "./soroban.ts";
import { database, type Deployment } from "./store.ts";

class StartupFailure extends Error {
	readonly stage: string;
	constructor(stage: string, cause: unknown) {
		super("Startup failed", { cause });
		this.stage = stage;
	}
}

async function start(env: NodeJS.ProcessEnv, origin: string, n: Deployment) {
	let stage = "GAME_NETWORK or DATABASE_URL";
	let pool: ReturnType<typeof database> | undefined;
	try {
		if (!env.DATABASE_URL || env.GAME_NETWORK !== "testnet")
			throw Error("Incomplete hosted configuration");
		stage = "contact settings";
		const auth = policy(n, env);
		stage = "receipt verifier settings";
		const attest = attestor(n, env);
		stage = "Stellar RPC and Wasm verification";
		await verify(n);
		stage = "PostgreSQL URL and TLS settings";
		pool = database(env.DATABASE_URL, true);
		// The operator initializes the schema separately. No DDL or background
		// process is required on a cold start.
		stage = "PostgreSQL connection and schema";
		await pool.query(
			"SELECT 1 FROM checkpoints, index_runs, web_sessions LIMIT 0",
		);
		stage = "Fastify startup";
		const refresh = refresher(pool, n);
		const app = application(origin, { pool, n, auth, attest, refresh });
		await app.ready();
		return { app, refresh };
	} catch (error) {
		await pool?.end();
		throw new StartupFailure(stage, error);
	}
}

function authorized(request: IncomingMessage, secret?: string) {
	if (!secret || !/^[a-zA-Z0-9_-]{32,128}$/.test(secret)) return false;
	const provided = Buffer.from(request.headers.authorization ?? "");
	const expected = Buffer.from(`Bearer ${secret}`);
	return (
		provided.length === expected.length && timingSafeEqual(provided, expected)
	);
}

export function hosted(env: NodeJS.ProcessEnv, boot = start) {
	let ready: ReturnType<typeof start> | undefined;
	return async function handler(
		request: IncomingMessage,
		response: ServerResponse,
	): Promise<void> {
		response.setHeader("Cache-Control", "private, no-store");
		function empty(status: number) {
			response.statusCode = status;
			response.end();
		}
		let stage = "deployment settings";
		try {
			const { method, headers } = request;
			if (method !== "GET" && method !== "POST") return empty(405);
			const path = request.url?.split("?", 1)[0];
			if (!path?.startsWith("/api/")) return empty(404);
			const daily = path === "/api/maintenance";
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
			if (!n) {
				if (method !== "GET" || path !== "/api/config") return empty(404);
				response.setHeader("Content-Type", "application/json; charset=utf-8");
				response.end("null");
				return;
			}
			const origin = env.APP_ORIGIN;
			if (
				!headers.host ||
				headers["x-forwarded-proto"] !== "https" ||
				origin !== `https://${headers.host}`
			)
				return empty(403);
			stage = "request validation";
			if (
				(headers.origin && headers.origin !== origin) ||
				(method === "POST" &&
					(headers.origin !== origin || headers["x-game"] !== "1"))
			)
				return empty(403);
			if (Number(headers["content-length"]) > 8192) return empty(413);

			// Coalesce cold starts. Transient RPC or DB outages must be retryable.
			stage = "startup";
			ready ??= boot(env, origin, n).catch((error) => {
				ready = undefined;
				throw error;
			});
			const { app, refresh } = await ready;
			if (daily) {
				stage = "maintenance";
				return empty((await refresh(true)) ? 204 : 503);
			}

			// Give Fastify the original HTTP streams, including its body limit and
			// cookie handling. Keep the function alive until the response completes.
			stage = "Fastify routing";
			app.routing(request, response);
			stage = "HTTP response";
			await finished(response, { cleanup: true });
		} catch (error) {
			// Only log fixed labels. Driver errors may contain credentials or payloads.
			const cause = error instanceof StartupFailure ? error.cause : error;
			if (error instanceof StartupFailure) stage = error.stage;
			if (
				cause instanceof Error &&
				"code" in cause &&
				(cause.code === "MODULE_NOT_FOUND" ||
					cause.code === "ERR_MODULE_NOT_FOUND")
			)
				stage = "missing module in function bundle";
			console.error(`Hosted Testnet API unavailable (${stage}).`);
			if (response.destroyed || response.writableEnded) return;
			if (response.headersSent) {
				response.destroy();
				return;
			}
			return empty(503);
		}
	};
}
