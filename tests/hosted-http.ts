import { once } from "node:events";
import { createServer, request, type RequestListener } from "node:http";
import type { TestContext } from "node:test";

// Exercise the Node handler over loopback while preserving the original HTTPS
// host and protocol, as seen by the function behind the Vercel proxy.
export function overHttp(t: TestContext, handler: RequestListener) {
	const server = createServer(handler);
	const listening = once(server, "listening");
	server.listen(0, "127.0.0.1");
	t.after(
		() =>
			new Promise<void>((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			}),
	);
	return async (req: Request) => {
		await listening;
		const address = server.address();
		if (!address || typeof address === "string") throw Error("No HTTP port");
		const url = new URL(req.url);
		const body = req.body ? Buffer.from(await req.arrayBuffer()) : undefined;
		return new Promise<Response>((resolve, reject) => {
			const client = request(
				{
					hostname: "127.0.0.1",
					port: address.port,
					agent: false,
					path: url.pathname + url.search,
					method: req.method,
					headers: {
						host: url.host,
						"x-forwarded-proto": url.protocol.slice(0, -1),
						...Object.fromEntries(req.headers),
					},
				},
				(res) => {
					const headers = new Headers();
					for (let i = 0; i < res.rawHeaders.length; i += 2)
						headers.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
					const chunks: Buffer[] = [];
					res.on("data", (chunk) => chunks.push(chunk));
					res.once("error", reject);
					res.once("end", () => {
						const status = res.statusCode ?? 500;
						resolve(
							new Response(status === 204 ? null : Buffer.concat(chunks), {
								status,
								headers,
							}),
						);
					});
				},
			);
			client.once("error", reject);
			client.end(body);
		});
	};
}
