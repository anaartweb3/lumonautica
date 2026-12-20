import { defineConfig } from "vite";
import { resolve } from "node:path";
const host = "127.0.0.1";
const local = {
	host,
	strictPort: true,
	cors: false,
	proxy: { "/api": { target: "http://127.0.0.1:3100" } },
};
export default defineConfig({
	root: "web",
	envDir: false,
	envPrefix: [],
	server: {
		...local,
		fs: {
			strict: true,
			allow: [resolve("web"), resolve("node_modules")],
			deny: ["**/.env*", "**/*.{crt,pem,key}", "**/.git/**", "**/.local/**"],
		},
	},
	preview: local,
	build: {
		outDir: "../dist",
		emptyOutDir: true,
		sourcemap: false,
		license: { fileName: "licenses.txt" },
		rolldownOptions: {
			output: {
				codeSplitting: {
					groups: [
						{
							name: "stellar-xdr",
							test: /[\\/]@stellar[\\/]stellar-sdk[\\/]lib[\\/]esm[\\/]xdr[\\/]/,
						},
					],
				},
			},
		},
	},
});
