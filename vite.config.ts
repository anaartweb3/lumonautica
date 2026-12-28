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
	plugins: [
		{
			name: "preload-latin-fonts",
			apply: "build",
			transformIndexHtml(_, { bundle }) {
				// Preload only the faces used on first paint, at their final hashed URLs.
				return Object.keys(bundle ?? {})
					.filter(
						(file) =>
							file.includes("-latin-wght-normal-") && file.endsWith(".woff2"),
					)
					.map((file) => ({
						tag: "link",
						attrs: {
							rel: "preload",
							as: "font",
							type: "font/woff2",
							crossorigin: "",
							href: `/${file}`,
						},
					}));
			},
		},
	],
	server: {
		...local,
		fs: {
			strict: true,
			allow: [resolve("web"), resolve("node_modules")],
			deny: [
				"**/.env*",
				"**/*.{crt,pem,key}",
				"**/.git/**",
				"**/.local/**",
				"**/web/api/**",
			],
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
