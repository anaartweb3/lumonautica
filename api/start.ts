import { database, initialize } from "./store.ts";
import { deployment } from "./config.ts";
import { policy } from "./privacy.ts";
import { application } from "./app.ts";
import { attestor } from "./soroban.ts";
import { verify } from "../web/src/chain.ts";
const n = deployment();
const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:3100";
async function configure() {
	if (!n) return;
	if (!process.env.DATABASE_URL) throw Error("PostgreSQL required for Testnet");
	if (process.env.AUTH_SECRET && !origin.startsWith("https://"))
		throw Error("Contact authentication requires HTTPS");
	const pool = database(process.env.DATABASE_URL);
	await verify(n);
	await initialize(pool);
	return { pool, n, auth: policy(n), attest: attestor(n) };
}
const app = application(origin, await configure());
console.info(
	"Lumonautica",
	await app.listen({ port: 3100, host: "127.0.0.1" }),
	n ? "Testnet" : "Local preview",
);
