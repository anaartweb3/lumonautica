import { isIP } from "node:net";
import Fastify from "fastify";
import type { Pool } from "pg";
import {
	history,
	mentorship,
	planetVisitors,
	rankings,
	roster,
	type Deployment,
} from "./store.ts";
import { assets } from "./static.ts";
import { privateRoutes, type Privacy } from "./privacy.ts";
import { verificationRoute, type Attest } from "./soroban.ts";
export function application(
	origin: string,
	live?: {
		pool: Pool;
		n: Deployment;
		auth?: Privacy;
		attest?: Attest;
		refresh?: () => Promise<boolean>;
	},
) {
	const url = new URL(origin);
	if (
		url.origin !== origin ||
		(url.protocol !== "https:" &&
			!["localhost", "127.0.0.1"].includes(url.hostname))
	)
		throw Error("Provide an exact HTTPS origin");
	const app = Fastify({
		logger: false,
		bodyLimit: 8192,
		requestTimeout: 10000,
		ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
	});
	if (!live?.refresh) assets(app);
	const rate = new Map<string, { at: number; count: number }>();
	app.addHook("onRequest", async (req, reply) => {
		if (!req.url.startsWith("/api/")) return;
		reply.header("Cache-Control", "private, no-store");
		if (
			(req.headers.origin && req.headers.origin !== origin) ||
			(req.method === "POST" &&
				(req.headers.origin !== origin || req.headers["x-game"] !== "1"))
		)
			return reply.code(403).send();
		const now = Date.now();
		if (rate.size > 4096) rate.clear();
		// Only the hosted adapter sits behind Vercel's trusted proxy.
		const forwarded = live?.refresh && req.headers["x-vercel-forwarded-for"];
		const ip =
			typeof forwarded === "string" && isIP(forwarded) ? forwarded : req.ip;
		const prior = rate.get(ip);
		const item =
			prior && prior.at + 60000 > now ? prior : { at: now, count: 0 };
		rate.set(ip, item);
		if (++item.count > 90) return reply.code(429).send();
	});
	app.setErrorHandler((err, _, reply) => {
		const code =
			err instanceof Error &&
			"statusCode" in err &&
			typeof err.statusCode === "number"
				? err.statusCode
				: 503;
		reply.code(code).send({ error: code === 403 ? "Denied" : "Unavailable" });
	});
	app.get("/api/config", async () =>
		live
			? {
					...live.n,
					contacts: !!live.auth,
					...(live.attest && { soroban: true }),
				}
			: null,
	);
	if (live) {
		const { pool, n, auth } = live;
		const refresh = live.refresh;
		if (refresh)
			app.addHook("preHandler", async (req) => {
				// Only the registered journal reads need an up-to-date checkpoint.
				if (
					req.method === "GET" &&
					req.routeOptions.url &&
					req.routeOptions.url !== "/api/config"
				) {
					try {
						await refresh();
					} catch {
						// The journal retains the last complete range and marks it stale.
						console.error(
							"Testnet index delayed. Check RPC history, Wasm and PostgreSQL.",
						);
					}
				}
			});
		if (live.attest) verificationRoute(app, live.attest);
		if (auth) privateRoutes(app, pool, n, auth, origin);
		app.get<{
			Params: { id: string };
			Querystring: { inbox?: string; page?: string };
		}>("/api/mentorship/:id", async (req, reply) => {
			const { id } = req.params;
			const { inbox = "0", page = "0" } = req.query;
			if (
				!/^[GC][A-Z2-7]{55}$/.test(id) ||
				![inbox, page].every(
					(v) => typeof v === "string" && /^\d{1,7}$/.test(v),
				)
			)
				return reply.code(400).send();
			return mentorship(pool, n, id, Number(inbox), Number(page));
		});
		app.get<{ Params: { id: string } }>(
			"/api/planets/:id/visitors",
			async (req, reply) => {
				const { id } = req.params;
				// The contract supports up to 24 planets, starting at Genesis (0).
				if (!/^(?:0|[1-9]\d?)$/.test(id) || Number(id) >= 24)
					return reply.code(400).send();
				return planetVisitors(pool, n, Number(id));
			},
		);
		app.get<{
			Params: { group: string };
			Querystring: { offset?: string; q?: string; own?: string };
		}>("/api/rank/:group", async (req, reply) => {
			const { group } = req.params,
				{ offset = "0", q = "", own = "" } = req.query;
			if (
				!["guilds", "players"].includes(group) ||
				typeof q !== "string" ||
				q.length > 30 ||
				typeof own !== "string" ||
				own.length > 56 ||
				!/^\d{1,7}$/.test(offset)
			)
				return reply.code(400).send();
			return rankings(pool, n, group, Number(offset), q, own);
		});
		app.get<{ Params: { id: string } }>("/api/guild/:id", async (req, reply) =>
			/^\d{1,9}$/.test(req.params.id)
				? roster(pool, n, Number(req.params.id))
				: reply.code(400).send(),
		);
		app.get<{ Params: { id: string } }>(
			"/api/history/:id",
			async (req, reply) =>
				/^G[A-Z2-7]{55}$/.test(req.params.id)
					? history(pool, n, req.params.id)
					: reply.code(400).send(),
		);
	}
	return app;
}
