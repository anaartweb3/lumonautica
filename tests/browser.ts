import { chromium } from "playwright";
import { Networks, StrKey } from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { application } from "../api/app.ts";
import { dexTarget } from "../web/src/dex.ts";
import { local, type Status } from "../web/src/game.ts";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
const app = application("http://127.0.0.1:3100");
const url = await app.listen({ host: "127.0.0.1", port: 0 });
await mkdir("test-results", { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });

// Inspect the scene before networkidle. Hold downloads at two distinct stages
// so the result does not depend on network speed or screenshot timing.
async function coldStart(width: number, height: number) {
	const page = await browser.newPage({ viewport: { width, height } });
	page.setDefaultTimeout(8000);
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	let showPosters!: () => void;
	let startRotation!: () => void;
	const posters = new Promise<void>((resolve) => {
		showPosters = resolve;
	});
	const surfaces = new Promise<void>((resolve) => {
		startRotation = resolve;
	});
	const requests: string[] = [];
	await page.route("**/*.webp", async (route) => {
		const path = new URL(route.request().url()).pathname;
		requests.push(path);
		if (path.startsWith("/first-")) await posters;
		else if (!path.startsWith("/rings-")) await surfaces;
		// Blend loses its foreground ring. Reflx gets the ring but no surface.
		if (path === "/rings-2.webp" || path === "/surface-5.webp")
			return route.abort("failed");
		await route.continue();
	});
	try {
		await page.goto(url, { waitUntil: "domcontentloaded" });
		await page.locator(".world .planet-fallback").nth(10).waitFor();
		await page.screenshot({ path: `test-results/first-paint-${width}.png` });
		await page
			.getByRole("button", { name: "Genesis, starting planet, quests" })
			.click();
		await page.locator(".portrait .planet-fallback").waitFor();
		assert.deepEqual(requests.sort(), [
			"/first-sky.webp",
			"/first-worlds.webp",
		]);
		showPosters();
		await page.locator(".portrait .poster").waitFor();
		await page.locator(".world .poster").nth(10).waitFor();
		await page
			.locator(".globe[data-art='5'] .rings")
			.waitFor({ state: "attached" });
		assert.equal(await page.locator(".globe .rings:visible").count(), 0);
		assert.equal(await page.locator(".globe canvas:visible").count(), 0);
		for (const selector of [".sky", ".hero"]) {
			await page.waitForFunction((s) => {
				const el = document.querySelector(s);
				return (
					el && getComputedStyle(el).backgroundImage.includes("first-sky.webp")
				);
			}, selector);
		}
		await page.screenshot({
			path: `test-results/first-portrait-${width}.png`,
			animations: "disabled",
		});
		await page.keyboard.press("Escape");
		await page.locator(".hero").waitFor({ state: "detached" });
		await page.waitForFunction(
			() => document.querySelector(".field")?.clientWidth === innerWidth,
		);
		assert.deepEqual(
			await page
				.locator(".galaxy")
				.evaluate((el) => [el.scrollLeft, el.scrollTop]),
			[0, 0],
		);
		await page.screenshot({
			path: `test-results/first-map-${width}.png`,
			animations: "disabled",
		});
		startRotation();
		await page.waitForLoadState("networkidle");
		await page.locator(".world canvas:visible").nth(8).waitFor();
		assert.equal(await page.locator(".world canvas:visible").count(), 9);
		for (const id of [2, 5]) {
			const globe = page.locator(`.world .globe[data-art='${id}']`);
			assert.ok(await globe.locator(".poster").isVisible());
			assert.equal(
				await globe.locator(".rings:visible, canvas:visible").count(),
				0,
			);
		}
		assert.equal(requests.filter((r) => r === "/surface-0.webp").length, 1);
		assert.deepEqual(errors, []);
		console.log("Passed cold start and lost artwork", width, height);
	} finally {
		showPosters();
		startRotation();
		await page.close();
	}
}

// A stale cache or failed initial download should still yield full artwork.
async function missingPreloads() {
	const page = await browser.newPage({ reducedMotion: "reduce" });
	page.setDefaultTimeout(8000);
	try {
		await page.route("**/first-*.webp", (route) => route.abort("failed"));
		await page.goto(url, { waitUntil: "networkidle" });
		await page.locator(".world .texture").nth(10).waitFor();
		assert.ok(
			await page
				.locator(".world .texture")
				.evaluateAll((images) =>
					images.every(
						(image) =>
							image instanceof HTMLImageElement && image.naturalWidth > 0,
					),
				),
		);
		assert.ok(
			await page
				.locator(".sky")
				.evaluate((el) =>
					getComputedStyle(el).backgroundImage.includes("deep-sky.webp"),
				),
		);
		assert.equal(await page.locator(".world canvas").count(), 0);
		console.log("Passed recovery from missing initial images");
	} finally {
		await page.close();
	}
}

async function frenVisits() {
	const page = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	});
	page.setDefaultTimeout(5000);
	await page.clock.install();
	const fren = page.locator(".fren");
	try {
		await page.goto(url, { waitUntil: "networkidle" });
		await page.clock.fastForward(4300);
		await fren.getByText("Hey, fren!").waitFor();
		await fren.locator(".fren-arm").waitFor();
		assert.equal(await fren.getAttribute("aria-hidden"), "true");
		assert.equal(
			await fren.evaluate((el) => getComputedStyle(el).pointerEvents),
			"none",
		);
		await page.clock.fastForward(5300);
		await fren.waitFor({ state: "detached" });
		await page.clock.fastForward(40_000);
		assert.equal(await fren.count(), 0);
		await page.clock.fastForward(46_000);
		await fren.locator(".fren-peek").waitFor();
		assert.equal(await fren.locator(".fren-bubble").count(), 0);
		await page.getByRole("button", { name: "Pause motion" }).click();
		await fren.waitFor({ state: "detached" });
		await page.clock.fastForward(95_000);
		assert.equal(await fren.count(), 0);
		await page.getByRole("button", { name: "Resume motion" }).click();
		await page.setViewportSize({ width: 375, height: 667 });
		await page.reload({ waitUntil: "networkidle" });
		await page.clock.fastForward(4300);
		await page.locator(".fren-side").waitFor();
		assert.ok(
			await fren.evaluate((el) => {
				const r = el.getBoundingClientRect();
				return Array.from(
					document.querySelectorAll(".world, .label, .float"),
				).every((n) => {
					const s = n.getBoundingClientRect();
					return (
						r.left >= s.right ||
						r.right <= s.left ||
						r.top >= s.bottom ||
						r.bottom <= s.top
					);
				});
			}),
		);
		await page.getByRole("button", { name: "Planet list" }).click();
		await fren.waitFor({ state: "detached" });
		await page.clock.fastForward(95_000);
		assert.equal(await fren.count(), 0);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.keyboard.press("Escape");
		await page.clock.fastForward(10_000);
		assert.equal(await fren.count(), 0);
		console.log("Passed Fren visits, compact placement and motion preferences");
	} finally {
		await page.close();
	}
}

try {
	await frenVisits();
	await coldStart(1440, 900);
	await coldStart(390, 844);
	await missingPreloads();
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
		[375, 667],
		[667, 375],
		[844, 390],
		[1024, 768],
	]) {
		const page = await browser.newPage({
			viewport: { width, height },
			reducedMotion: "reduce",
			hasTouch: width < 720,
		});
		const issues: string[] = [];
		page.on("pageerror", (err) => issues.push(err.message));
		page.on("console", (event) => {
			if (event.type() === "error") issues.push(event.text());
		});
		await page.goto(url, { waitUntil: "networkidle" });
		await page.screenshot({ path: `test-results/atlas-${width}.png` });
		const button = (name: string) =>
			page.getByRole("button", { name, exact: true });
		page.setDefaultTimeout(4000);
		const slogan = button("Lumonautica").getByText(
			"Discover Stellar Together",
			{
				exact: true,
			},
		);
		await slogan.waitFor();
		const position = await slogan.boundingBox();
		assert.ok(position && position.y >= 0);
		assert.ok(
			position.y + position.height <=
				(await page.locator(".nav").evaluate((el) => el.clientHeight)),
		);
		const network = button("Switch network, Testnet");
		await network.click();
		assert.equal(await page.locator(".network-report").count(), 0);
		assert.equal(await page.getByText("Wallet unavailable").count(), 0);
		await button("Mainnet").click();
		await button("Switch network, Mainnet").waitFor();
		assert.deepEqual(await slogan.boundingBox(), position);
		assert.equal(await button("Connect wallet").count(), 0);
		await button("Profile").click();
		await page.getByText(/Mainnet preview/).waitFor();
		await button("Switch network").click();
		await button("Testnet").click();
		await network.waitFor();
		await button("Connect wallet").waitFor();
		assert.equal(await page.locator(".world").count(), 11);
		assert.equal(await page.locator(".world canvas").count(), 0);
		await button("Soroban, preview").click();
		await page.getByText("Technical · Preview").waitFor();
		assert.equal(await page.locator(".planet-visitors").count(), 0);
		const rotation = page.getByRole("slider", { name: "Rotate planet" });
		await rotation.press("ArrowRight");
		assert.equal(await rotation.inputValue(), "2");
		await page.locator(".portrait canvas").waitFor();
		await page.getByText("Genesis → Soroban").waitFor();
		await button("Preview flight").click();
		await page.getByText("Flight preview").waitFor();
		assert.equal(await page.locator(".craft.flying").count(), 0);
		await button("End preview").click();
		await button("Meridian, quests").click();
		await page.getByText("Diplomatic · Meridian missions").waitFor();
		await page.getByText("Genesis → Aquarius → Meridian").waitFor();
		await page.keyboard.press("Escape");
		await button("Curve, preview").click();
		const curve = page.getByRole("dialog", { name: "Curve" });
		await curve.getByText("StableSwap · Preview").waitFor();
		await curve.getByText("Genesis → Soroswap → Blend → Curve").waitFor();
		assert.equal(
			await curve
				.getByRole("link", { name: "Curve Stellar on DefiLlama" })
				.getAttribute("href"),
			"https://defillama.com/protocol/curve-stellar",
		);
		await button("Preview flight").click();
		await page.getByText("Flight preview").waitFor();
		await button("End preview").click();
		for (const [name, category, route, host] of [
			[
				"Reflector",
				"Price oracle",
				"Genesis → Aquarius → XOXNO → Reflector",
				"reflector.network",
			],
			[
				"Thruput",
				"Parallel execution",
				"Genesis → Soroswap → Thruput",
				"www.thruput.network",
			],
		]) {
			await button(`${name}, preview`).click();
			const world = page.getByRole("dialog", { name });
			await world.getByText(`${category} · Preview`).waitFor();
			await world.getByText(route).waitFor();
			assert.equal(
				await world.getByRole("link").getAttribute("href"),
				`https://${host}`,
			);
			assert.equal(
				await world.getByRole("button", { name: "Claim XP" }).count(),
				0,
			);
			await button("Preview flight").click();
			await page.getByText("Flight preview").waitFor();
			await button("End preview").click();
		}
		if (width < 720) await button("Planet list").tap();
		else await button("Planet list").click();
		await page.getByRole("dialog").getByText("Reflx").click();
		await page.getByText("Genesis → Aquarius → Reflx").waitFor();
		await page
			.getByText("Preview · travel available · no DApp quests yet")
			.waitFor();
		await page.screenshot({ path: `test-results/route-${width}.png` });
		await page.keyboard.press("Escape");
		await button("Zoom in").click();
		await button("Recenter map").click();
		const genesis = button("Genesis, starting planet, quests");
		await genesis.focus();
		await page.keyboard.press("+");
		assert.equal(await page.locator("output").textContent(), "125%");
		assert.deepEqual(await slogan.boundingBox(), position);
		await page.keyboard.press("Home");
		assert.equal(await page.locator("output").textContent(), "100%");
		await page.mouse.move(width * 0.53, height * 0.52);
		await page.mouse.down();
		await page.mouse.move(width * 0.59, height * 0.55, { steps: 5 });
		await page.mouse.up();
		await button("Recenter map").click();
		await button("Genesis, starting planet, quests").click();
		await page.getByText("Visit five different planets").waitFor();
		await page.keyboard.press("Escape");
		await page.context().setOffline(true);
		await page.getByRole("alert").getByText("You’re offline").waitFor();
		await page.context().setOffline(false);
		await page.getByRole("alert").waitFor({ state: "hidden" });
		for (const name of ["Guild", "Leaderboard", "Profile", "Connect wallet"]) {
			await button(name).first().click();
			if (name === "Connect wallet") {
				await button("Connect Varial").click();
				await page
					.getByText(/Varial was not detected|Connection rejected/)
					.waitFor({ timeout: 8000 });
			}
			await page.keyboard.press("Escape");
		}
		await button("Dismiss error").click();
		const sky = page.locator(".sky");
		assert.equal(
			await sky.evaluate((el) => getComputedStyle(el, "::after").animationName),
			"none",
		);
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.mouse.move(1, 1);
		await page.waitForFunction(
			() => {
				const globes =
					document.querySelectorAll<HTMLCanvasElement>(".world canvas");
				return (
					globes.length === 11 &&
					Array.from(globes).every(
						(c) =>
							c.getContext("2d")?.getImageData(c.width / 2, c.height / 2, 1, 1)
								.data[3] === 255,
					)
				);
			},
			undefined,
			{ timeout: 10000 },
		);
		await page.screenshot({ path: `test-results/moving-${width}.png` });
		const overlaps = await page.evaluate(() => {
			const elements = [
				...document.querySelectorAll(
					".brand,.nav nav,.network,.connect,.label,.float,.map-title,.world",
				),
			].filter((n) => n.getBoundingClientRect().width);
			const result: string[] = [];
			for (const [i, a] of elements.entries()) {
				const r = a.getBoundingClientRect();
				if (
					r.left < 0 ||
					r.top < 0 ||
					r.right > innerWidth ||
					r.bottom > innerHeight
				)
					result.push(a.className);
				for (const b of elements.slice(i + 1)) {
					if (a.contains(b) || b.contains(a)) continue;
					const s = b.getBoundingClientRect();
					if (
						r.left < s.right &&
						r.right > s.left &&
						r.top < s.bottom &&
						r.bottom > s.top
					)
						result.push(`${a.textContent} overlaps ${b.textContent}`);
				}
			}
			return result;
		});
		assert.deepEqual(overlaps, []);
		await button("Pause motion").click();
		assert.equal(await page.locator(".world canvas").count(), 0);
		assert.equal(
			await sky.evaluate(
				(el) => getComputedStyle(el, "::after").animationPlayState,
			),
			"paused",
		);
		if (width === 1440) {
			// Sample the paused fade deterministically without waiting twelve seconds.
			const levels = await sky.evaluate((el) => {
				const fade = el
					.getAnimations({ subtree: true })
					.find(
						(a) =>
							a instanceof CSSAnimation && a.animationName === "nebula-levels",
					);
				if (!fade) throw Error("Missing nebula fade");
				const original = fade.currentTime;
				const values = [0, 6000, 12000].map((time) => {
					fade.currentTime = time;
					return Number(getComputedStyle(el, "::after").opacity);
				});
				fade.currentTime = original;
				return values;
			});
			assert.deepEqual(levels, [0.15, 0.5, 0.85]);
		}
		await button("Resume motion").click();
		await page.waitForFunction(
			() =>
				document.querySelectorAll(".world canvas[data-painted]").length === 11,
		);
		const meridian = button("Meridian, quests");
		if (width < 720) await meridian.tap();
		else {
			await meridian.hover();
			if (height > 640)
				await meridian.getByText("2 hops · 10 energy").waitFor();
			await meridian.click();
		}
		await button("Preview flight").click();
		await page.locator(".craft.flying").waitFor();
		assert.deepEqual(await slogan.boundingBox(), position);
		assert.equal(await page.locator(".lit").count(), 2);
		const craft = page.locator(".craft");
		const start = await craft.boundingBox();
		assert.ok(start);
		await page.waitForFunction(
			(x) =>
				(document.querySelector(".craft")?.getBoundingClientRect().x ?? 0) >
				x + 40,
			start.x,
		);
		await page.screenshot({ path: `test-results/flight-${width}.png` });
		await page
			.locator(".craft.flying")
			.waitFor({ state: "detached", timeout: 10000 });
		await page.getByText("Genesis → Aquarius → Meridian").waitFor();
		await button("End preview").click();
		assert.equal(await page.locator(".flight").count(), 0);
		assert.ok(await genesis.isVisible());
		assert.deepEqual(issues, []);
		console.log("Passed", width, height);
		await page.close();
	}
	// Isolate network selection and profile checks from real extensions.
	const page = await browser.newPage({ reducedMotion: "reduce" });
	page.setDefaultTimeout(6000);
	const failures: string[] = [];
	page.on("pageerror", (error) => failures.push(error.message));
	// Bundle the SDK fixture in memory so production assets stay untouched.
	const built = await build({
		build: { write: false },
		logLevel: "error",
		resolve: {
			alias: {
				"@stellar/varial-sdk": resolve("tests/fixtures/varial.ts"),
				"./wallet.ts": resolve("tests/fixtures/wallet.ts"),
			},
		},
	});
	const result = Array.isArray(built) ? built[0] : built;
	assert.ok("output" in result);
	for (const file of result.output) {
		if (file.type === "chunk" || file.fileName === "index.html") {
			const path = file.type === "chunk" ? file.fileName : "";
			await page.route(`${url}/${path}`, (route) =>
				route.fulfill({
					contentType: file.type === "chunk" ? "text/javascript" : "text/html",
					body: file.type === "chunk" ? file.code : Buffer.from(file.source),
				}),
			);
		}
	}
	await page.goto(url, { waitUntil: "networkidle" });
	const click = (name: string) =>
		page.getByRole("button", { name, exact: true }).click();
	const setWalletNetwork = (name: "Mainnet" | "Testnet") =>
		page.evaluate((network) => {
			document.body.dataset.fixtureNetwork = network;
			window.dispatchEvent(new Event("focus"));
		}, name);
	const body = page.locator("body");
	await click("Switch network, Testnet");
	await setWalletNetwork("Mainnet");
	await click("Testnet");
	assert.equal(await page.getByText(/Varial confirmed/).count(), 0);
	await click("Switch network, Testnet");
	const requests: string[] = [];
	page.on("request", (r) => {
		if (!r.url().startsWith(url) || r.url().includes("/api/"))
			requests.push(r.url());
	});
	await click("Mainnet");
	await page.getByRole("button", { name: "Switch network, Mainnet" }).waitFor();
	await click("Guild");
	await page.getByText(/Mainnet preview/).waitFor();
	await page.keyboard.press("Escape");
	await click("Genesis, starting planet, quests");
	await page.getByRole("dialog", { name: "Genesis" }).waitFor();
	assert.equal(await page.locator(".planet-visitors").count(), 0);
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: /^Blend/ }).click();
	await page.getByRole("dialog", { name: "Blend" }).waitFor();
	assert.equal(await page.locator(".blend-quest").count(), 0);
	await page.keyboard.press("Escape");
	assert.equal(requests.length, 0);
	await click("Switch network, Mainnet");
	await click("Testnet");
	await page.getByRole("button", { name: "Switch network, Testnet" }).waitFor();
	assert.equal(await body.getAttribute("data-fixture-checked"), null);
	assert.equal(await body.getAttribute("data-fixture-access"), null);
	await click("Connect wallet");
	await click("Connect Varial");
	await page.getByRole("dialog", { name: "Switch to Testnet" }).waitFor();
	await page.getByText("Settings → Network → Testnet").waitFor();
	await page.getByText("Varial is on Mainnet").waitFor();
	assert.equal(await page.getByRole("alert").count(), 0);
	await click("Check again");
	await page.getByText("Varial is on Mainnet").waitFor();
	assert.equal(await body.getAttribute("data-fixture-access"), null);
	await click("Cancel");
	await body.evaluate((element) => {
		delete element.dataset.fixtureChecked;
	});
	await setWalletNetwork("Testnet");
	await page.getByRole("button", { name: "Connect Varial" }).waitFor();
	assert.equal(await body.getAttribute("data-fixture-checked"), null);
	assert.equal(await page.getByText(/Varial is on Testnet/).count(), 0);
	await setWalletNetwork("Mainnet");
	await click("Connect Varial");
	await page.getByText("Varial is on Mainnet").waitFor();
	await setWalletNetwork("Testnet");
	await page.getByText(/Varial is on Testnet. Select Connect Varial/).waitFor();
	assert.equal(await body.getAttribute("data-fixture-access"), null);
	await click("Connect Varial");
	await page.getByText("Varial connected · Stellar Testnet").waitFor();
	await page.keyboard.press("Escape");
	const account = await page
		.getByRole("button", { name: "Wallet details" })
		.innerText();
	await click("Profile");
	const profile = page.getByRole("dialog", { name: "Profile" });
	await profile.getByText("Varial connected · Testnet").waitFor();
	await profile.getByText(account.trim(), { exact: true }).waitFor();
	await profile.getByText(/Lumonaut registration opens/).waitFor();
	assert.doesNotMatch(
		await profile.innerText(),
		/Connect a wallet|Connect wallet|Register Lumonaut|\d+ XP/i,
	);
	await page.screenshot({ path: "test-results/profile-connected.png" });
	await page.setViewportSize({ width: 320, height: 640 });
	await page.screenshot({ path: "test-results/profile-connected-mobile.png" });
	const avatar = await profile.locator(".avatar").boundingBox();
	assert.ok(avatar && avatar.width === avatar.height);
	await click("View wallet");
	await click("Disconnect");
	await click("Profile");
	await profile.getByText(/Connect a wallet/).waitFor();
	assert.equal(
		await profile.getByText("Varial connected · Testnet").count(),
		0,
	);
	await page.keyboard.press("Escape");
	await click("Connect wallet");
	await click("Connect Varial");
	await page.getByText("Varial connected · Stellar Testnet").waitFor();
	await page.keyboard.press("Escape");
	await click("Switch network, Testnet");
	await page.getByText("Varial is on Testnet").waitFor();
	await click("Mainnet");
	await page.getByText("Switch to Mainnet in Varial").waitFor();
	await setWalletNetwork("Mainnet");
	await page.getByRole("button", { name: "Switch network, Mainnet" }).waitFor();
	assert.equal(
		await page.getByRole("button", { name: "Wallet details" }).count(),
		0,
	);
	await click("Switch network, Mainnet");
	await click("Testnet");
	await page.getByRole("button", { name: "Connect wallet" }).waitFor();
	await setWalletNetwork("Testnet");
	assert.deepEqual(failures, []);
	console.log(
		"Passed network change detection, read-only isolation and connected preview profile",
	);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.clock.install();
	// A successful null config is a deliberate local preview, even after reconnecting.
	await page
		.locator(".map-title")
		.getByText(/5 active quests/)
		.waitFor();
	const previewRequests = requests.length;
	await page.evaluate(() => window.dispatchEvent(new Event("online")));
	await page.clock.fastForward(65_000);
	assert.equal(requests.length, previewRequests);
	await page.route(`${url}/api/config`, (route) =>
		route.fulfill({
			json: { contract: "fixture", hash: "0".repeat(64), contacts: false },
		}),
	);
	await page.route(`${url}/api/planets/*/visitors`, (route) => {
		const id = new URL(route.request().url()).pathname.split("/")[3];
		return route.fulfill({
			json: { ledger: "123", stale: false, visitors: id === "0" ? 2 : 0 },
		});
	});
	// Hold the cold start past its deadline, then lose the next server and RPC
	// reads. The same open leaderboard must recover without a reload or wallet.
	let attempts = 0;
	let unblock!: () => void;
	const stalled = new Promise<void>((done) => {
		unblock = done;
	});
	await page.route(
		`${url}/api/config`,
		async (route) => {
			attempts++;
			if (attempts === 1) {
				await stalled;
				return route.fulfill({ contentType: "application/json", body: "null" });
			}
			if (attempts === 2) return route.fulfill({ status: 503 });
			return route.fallback();
		},
		{ times: 4 },
	);
	await page.route(
		`${url}/api/rank/players?*`,
		(route) => route.fulfill({ json: { rows: [], ledger: 123, stale: false } }),
		{ times: 1 },
	);
	await page.reload({ waitUntil: "domcontentloaded" });
	const mapTitle = page.locator(".map-title");
	await page
		.locator(".log")
		.getByText(/Loading Testnet/)
		.waitFor();
	assert.doesNotMatch(await mapTitle.innerText(), /active quests/);
	await click("Genesis, starting planet, quests");
	assert.equal(await page.locator(".mission-progress").count(), 0);
	await page.keyboard.press("Escape");
	await click("Leaderboard");
	const standings = page.getByRole("dialog", { name: "Leaderboard" });
	await standings.getByText(/Loading Testnet/).waitFor();
	assert.doesNotMatch(await standings.innerText(), /after deployment/);
	await page.evaluate(() => {
		document.body.dataset.failAtlas = "yes";
		document.body.dataset.blendActive = "all";
	});
	const retry = standings.getByRole("button", { name: "Retry now" });
	await page.clock.fastForward(16_000);
	await retry.waitFor();
	unblock();
	assert.equal(attempts, 1);
	const unavailable = page.waitForResponse(
		(r) => r.url() === `${url}/api/config` && r.status() === 503,
	);
	await page.clock.fastForward(1600);
	await unavailable;
	await standings.getByText(/Retrying automatically/).waitFor();
	assert.equal(attempts, 2);
	await page.clock.fastForward(5100);
	await page.waitForFunction(() => !document.body.dataset.failAtlas);
	await standings.getByText(/Retrying automatically/).waitFor();
	assert.equal(attempts, 3);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", {
			configurable: true,
			value: true,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await page.clock.fastForward(65_000);
	assert.equal(attempts, 3);
	await page.context().setOffline(true);
	await standings.getByText("You’re offline").waitFor();
	await page.evaluate(() => {
		Reflect.deleteProperty(document, "hidden");
		document.dispatchEvent(new Event("visibilitychange"));
	});
	assert.equal(attempts, 3);
	// Browsers may wake a tab at the same time as it reconnects.
	await page.evaluate(() =>
		window.addEventListener(
			"online",
			() => {
				document.dispatchEvent(new Event("visibilitychange"));
			},
			{ once: true },
		),
	);
	const beforeReconnect = requests.length;
	await page.context().setOffline(false);
	await standings.getByText(/Ledger 123/).waitFor();
	await mapTitle.getByText(/10 active quests/).waitFor();
	assert.equal(attempts, 4);
	assert.equal(
		requests.slice(beforeReconnect).filter((url) => url.endsWith("/api/config"))
			.length,
		1,
	);
	assert.equal(await retry.count(), 0);
	assert.equal(await body.getAttribute("data-fixture-access"), null);
	// A wallet connected during an outage must still get its own profile read.
	// A visitor retry must never be mistaken for an unregistered player.
	await page.route(
		`${url}/api/config`,
		(route) => route.fulfill({ status: 429 }),
		{ times: 2 },
	);
	await page.setViewportSize({ width: 320, height: 640 });
	await page.reload({ waitUntil: "networkidle" });
	await page
		.locator(".log")
		.getByText(/Retrying Testnet/)
		.waitFor();
	await page.screenshot({ path: "test-results/startup-mobile.png" });
	await click("Connect wallet");
	await click("Connect Varial");
	await page.getByText("Varial connected · Stellar Testnet").waitFor();
	const signup = page.getByRole("textbox", { name: "Permanent Lumonaut name" });
	assert.equal(await signup.count(), 0);
	await page.clock.fastForward(5000);
	assert.equal(await signup.count(), 0);
	await click("Retry now");
	await signup.waitFor();
	assert.equal(await body.getAttribute("data-status-reads"), "1");
	await click("Disconnect");
	await page.setViewportSize({ width: 1440, height: 900 });
	assert.deepEqual(failures, []);
	console.log("Passed cold Testnet recovery and deliberate preview isolation");
	await page.reload({ waitUntil: "networkidle" });
	// Kit discovery must not request access or wake the direct Varial adapter.
	await page.setViewportSize({ width: 360, height: 740 });
	await click("Connect wallet");
	const options = await page
		.getByRole("dialog")
		.getByRole("button")
		.evaluateAll((items) => items.map((item) => item.textContent?.trim()));
	assert.ok(options.includes("Connect Varial"));
	assert.equal(
		options.indexOf("Stellar Wallets Kit"),
		options.indexOf("Connect Varial") + 1,
	);
	await page.screenshot({ path: "test-results/connect-options.png" });
	await click("Stellar Wallets Kit");
	await page.getByText(/No supported wallets detected/).waitFor();
	assert.ok(await page.getByRole("button", { name: /Noir/ }).isDisabled());
	await page.evaluate(
		({ address, testnet, mainnet }) => {
			const state = document.body.dataset;
			state.kitAddress = address;
			state.kitNetwork = mainnet;
			Object.assign(window, {
				noir: {
					stellar: {
						isNoir: true,
						async getNetwork() {
							return {
								network: state.kitNetwork === testnet ? "TESTNET" : "PUBLIC",
								networkPassphrase: state.kitNetwork,
							};
						},
						async requestAccess() {
							state.kitAccess = String(Number(state.kitAccess ?? 0) + 1);
							if (state.kitAccess === "1") {
								await new Promise((resolve) =>
									window.addEventListener("fixture-access", resolve, {
										once: true,
									}),
								);
							}
							return { address: state.kitAddress };
						},
						async getAddress() {
							return { address: state.kitAddress };
						},
						async signTransaction() {
							throw Error("Unexpected signature request");
						},
						async disconnect() {
							state.kitDisconnected = "yes";
						},
					},
				},
			});
		},
		{
			address: StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(3)),
			testnet: Networks.TESTNET,
			mainnet: Networks.PUBLIC,
		},
	);
	await click("Check again");
	await page.getByRole("button", { name: "Noir", exact: true }).waitFor();
	await page.screenshot({ path: "test-results/wallet-kit.png" });
	await click("Noir");
	await page.getByText("Noir is on Mainnet").waitFor();
	assert.equal(await body.getAttribute("data-kit-access"), null);
	await page.evaluate((network) => {
		document.body.dataset.kitNetwork = network;
		window.dispatchEvent(new Event("focus"));
	}, Networks.TESTNET);
	await page.getByText(/Noir is on Testnet. Select Noir/).waitFor();
	await click("Noir");
	await page.locator('body[data-kit-access="1"]').waitFor();
	await click("Cancel");
	await page.evaluate(() => window.dispatchEvent(new Event("fixture-access")));
	await page.getByRole("button", { name: "Noir", exact: true }).waitFor();
	assert.equal(await signup.count(), 0);
	await click("Noir");
	await signup.waitFor();
	await page.getByText("Noir connected · Stellar Testnet").waitFor();
	await signup.fill("FirstLumonaut");
	await click("Register Lumonaut");
	await page.getByRole("button", { name: "Confirm in Noir" }).waitFor();
	await page.keyboard.press("Escape");
	await click("Disconnect");
	await page.locator("body[data-kit-disconnected=yes]").waitFor();
	await click("Connect wallet");
	await click("Stellar Wallets Kit");
	await click("Noir");
	await signup.waitFor();
	await page.evaluate(() => {
		document.body.dataset.kitAddress = "";
		window.dispatchEvent(new Event("focus"));
	});
	await page.getByText("Wallet disconnected").waitFor();
	assert.equal(await body.getAttribute("data-kit-access"), "3");
	assert.equal(await body.getAttribute("data-fixture-checked"), null);
	assert.deepEqual(failures, []);
	console.log(
		"Passed Kit discovery, network recovery, approval UI and session isolation",
	);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.reload({ waitUntil: "networkidle" });
	// Visitor data is public, optional, and scoped to the selected destination.
	const visitors = page.locator(".planet-visitors");
	const total = visitors.locator("strong");
	await click("Genesis, starting planet, quests");
	await total.filter({ hasText: /^2$/ }).waitFor();
	await page.keyboard.press("Escape");
	await click("Planet list");
	await page.getByRole("dialog").getByText("XOXNO").click();
	await visitors.getByText("Unique visitors").waitFor();
	await total.filter({ hasText: /^0$/ }).waitFor();
	const planetUrl = `${url}/api/planets/4/visitors`;
	await page.route(planetUrl, (route) => route.fulfill({ json: null }), {
		times: 1,
	});
	await click("Refresh from Testnet");
	await visitors.getByText("Waiting for the first update.").waitFor();
	assert.equal(await total.innerText(), "—");
	await page.route(planetUrl, (route) => route.fulfill({ status: 503 }), {
		times: 1,
	});
	await click("Refresh from Testnet");
	await visitors.getByText("Count unavailable.").waitFor();
	assert.equal(await total.innerText(), "—");
	assert.ok(
		await page.getByRole("button", { name: "Preview flight" }).isEnabled(),
	);
	await page.route(
		planetUrl,
		(route) =>
			route.fulfill({
				json: { ledger: "124", stale: true, visitors: 1 },
			}),
		{ times: 1 },
	);
	await click("Refresh from Testnet");
	await visitors.getByText("Testnet updates delayed").waitFor();
	assert.equal(await total.innerText(), "1");
	await page.route(
		planetUrl,
		(route) =>
			route.fulfill({
				json: { ledger: "125", stale: false, visitors: 2 },
			}),
		{ times: 1 },
	);
	await click("Refresh from Testnet");
	await visitors.getByText("Each Testnet wallet counts once.").waitFor();
	assert.equal(await total.innerText(), "2");
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		assert.ok(
			await visitors.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/visitors-${width}.png` });
	}
	await page.keyboard.press("Escape");
	await page.setViewportSize({ width: 1440, height: 900 });
	console.log(
		"Passed public planet counts, empty and delayed indexes, and recovery",
	);
	await click("Connect wallet");
	await click("Connect Varial");
	const name = page.getByRole("textbox", { name: "Permanent Lumonaut name" });
	const register = page.getByRole("button", { name: "Register Lumonaut" });
	const error = page.locator("#name-error");
	await name.waitFor();
	assert.equal(await error.innerText(), "");
	await register.click();
	assert.match(await error.innerText(), /Enter/);
	assert.ok(await name.evaluate((el) => el === document.activeElement));
	await name.fill("First Lumonaut");
	assert.match(await error.innerText(), /Spaces/);
	assert.equal(await name.getAttribute("aria-invalid"), "true");
	assert.ok(await register.isDisabled());
	await name.press("Enter");
	assert.equal(await name.inputValue(), "First Lumonaut");
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		await page.screenshot({ path: `test-results/registration-${width}.png` });
	}
	await click("Use First_Lumonaut");
	assert.equal(await name.inputValue(), "First_Lumonaut");
	assert.equal(await name.getAttribute("aria-invalid"), "false");
	assert.equal(await error.innerText(), "");
	assert.ok(await register.isEnabled());
	await name.fill("aDmIn");
	assert.match(await error.innerText(), /reserved/);
	await name.fill("A".repeat(31));
	assert.equal((await name.inputValue()).length, 31);
	assert.match(await error.innerText(), /30/);
	assert.equal(
		await page.locator("body").getAttribute("data-registration"),
		null,
	);
	await name.fill("Moon_42");
	await register.click();
	const alert = page.getByRole("alert");
	await alert.getByText(/That name is taken/).waitFor();
	assert.equal(
		await page.locator("body").getAttribute("data-registration"),
		"Moon_42",
	);
	assert.deepEqual(failures, []);
	console.log(
		"Passed registration feedback, correction and contract rejection",
	);
	await click("Dismiss error");
	assert.equal(await alert.count(), 0);
	assert.equal(await name.inputValue(), "Moon_42");
	await name.fill("FirstLumonaut");
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[667, 375],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await register.click();
		await page.getByRole("timer").waitFor();
		await click("Confirm in Varial");
		await alert.getByText("Testnet rejected the transaction").waitFor();
		assert.match(await alert.innerText(), /Refresh from Testnet/);
		assert.match(await alert.innerText(), /Error code · txBadSeq/);
		assert.equal(await name.inputValue(), "FirstLumonaut");
		const refresh = await page
			.getByRole("button", { name: "Refresh from Testnet" })
			.boundingBox();
		const header = await page.locator("dialog header").boundingBox();
		const box = await alert.boundingBox();
		assert.ok(
			box &&
				refresh &&
				header &&
				header.y + header.height <= refresh.y &&
				refresh.y + refresh.height <= box.y &&
				box.x >= 0 &&
				box.x + box.width <= width &&
				box.y + box.height <= height,
		);
		await page.screenshot({ path: `test-results/testnet-error-${width}.png` });
		await click("Dismiss error");
	}
	await register.click();
	await page.getByRole("timer").waitFor();
	await page.clock.fastForward(91_000);
	await alert.getByText("Quote expired").waitFor();
	assert.equal(
		await page.getByRole("button", { name: "Confirm in Varial" }).count(),
		0,
	);
	await click("Get new estimate");
	await page.getByRole("timer").waitFor();
	assert.deepEqual(failures, []);
	console.log(
		"Passed dismissible transaction alerts, quote expiry and fresh review",
	);
	const welcome = page.getByRole("dialog", { name: "Registration complete" });
	assert.equal(await welcome.count(), 0);
	await page.evaluate(() => {
		document.body.dataset.confirmRegistration = "yes";
	});
	await click("Confirm in Varial");
	await welcome
		.getByRole("heading", { name: "Welcome, FirstLumonaut!" })
		.waitFor();
	await welcome.getByText("Level 1").waitFor();
	assert.match(await welcome.innerText(), /Stellar\sTestnet/);
	assert.match(await welcome.innerText(), /0 XP/);
	assert.match(await welcome.innerText(), /100 energy/);
	const quests = welcome.getByRole("button", { name: "View Genesis quests" });
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
		[667, 375],
	]) {
		await page.setViewportSize({ width, height });
		const box = await welcome.boundingBox();
		assert.ok(
			box &&
				box.x >= 0 &&
				box.x + box.width <= width &&
				box.y >= 0 &&
				box.y + box.height <= height,
		);
		assert.ok(await welcome.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/welcome-${width}.png` });
	}
	await quests.click();
	await page
		.getByRole("dialog", { name: "Genesis" })
		.getByText("Visit five different planets")
		.waitFor();
	await page.keyboard.press("Escape");
	const hud = page.locator(".hud");
	const hudName = hud.locator(".hud-name");
	assert.equal(await hudName.innerText(), "FirstLumonaut");
	await click("Wallet details");
	await click("Disconnect");
	assert.equal(await hud.count(), 0);
	const wallet = page.getByRole("dialog", { name: "Wallet" });
	const openProfile = wallet.getByRole("button", { name: "Open profile" });
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		await page.reload({ waitUntil: "networkidle" });
		await click("Connect wallet");
		await click("Connect Varial");
		await hud.waitFor();
		assert.equal(await page.getByRole("dialog").count(), 0);
		assert.equal(await hudName.innerText(), "FirstLumonaut");
		assert.match(await hud.innerText(), /Lv\. 1/);
		await page.screenshot({ path: `test-results/reconnect-${width}.png` });
		await click("Wallet details");
		await openProfile.waitFor();
		assert.equal(await register.count(), 0);
		await click("Refresh from Testnet");
		await openProfile.waitFor();
		await click("Disconnect");
	}
	// A manual wallet visit during the connection must survive a late response.
	await click("Connect wallet");
	let release!: () => void;
	const hold = new Promise<void>((done) => {
		release = done;
	});
	await page.route(
		`${url}/api/config`,
		async (route) => {
			await hold;
			await route.fallback();
		},
		{ times: 1 },
	);
	await click("Connect Varial");
	await wallet.getByText(/Checking your Lumonaut/).waitFor();
	assert.equal(await register.count(), 0);
	await page.keyboard.press("Escape");
	await click("Wallet details");
	assert.equal(await register.count(), 0);
	release();
	await openProfile.waitFor();
	assert.equal(await welcome.count(), 0);
	await click("Disconnect");
	await click("Connect wallet");
	await page.route(
		`${url}/api/config`,
		(route) => route.fulfill({ status: 503 }),
		{ times: 1 },
	);
	await click("Connect Varial");
	await wallet.getByRole("alert").getByText("Live data unavailable").waitFor();
	assert.match(
		await wallet.getByRole("alert").innerText(),
		/game server configuration/,
	);
	assert.equal(await register.count(), 0);
	await click("Refresh from Testnet");
	await openProfile.waitFor();
	assert.equal(await alert.count(), 0);
	console.log(
		"Passed registered reconnect and manual wallet access during a slow lookup",
	);

	await page.keyboard.press("Escape");
	await click("Curve, preview");
	const curve = page.getByRole("dialog", { name: "Curve" });
	const travelToCurve = curve.getByRole("button", {
		name: "Travel to Curve",
		exact: true,
	});
	await travelToCurve.waitFor();
	await page.evaluate(() => {
		document.body.dataset.worlds = "8";
	});
	await click("Refresh from Testnet");
	await curve.getByText("StableSwap · Flight preview only").waitFor();
	assert.equal(await travelToCurve.count(), 0);
	assert.equal(await curve.locator(".planet-visitors").count(), 0);
	await click("View Genesis quests");
	const curveNotice = page.getByText(/Preview only · Curve/);
	await curveNotice.waitFor();
	await page.getByText("1 / 11 visited · +100 XP").waitFor();
	await page.getByText("1 / 11 planets visited").waitFor();
	await page
		.getByText(/Still to visit · .*Meridian, Curve, Reflector, Thruput/)
		.waitFor();
	const planetBar = page.getByRole("progressbar", { name: "Planets visited" });
	assert.equal(await planetBar.getAttribute("max"), "11");
	assert.equal(await planetBar.getAttribute("value"), "1");
	await page.evaluate(() => {
		document.body.dataset.worlds = "9";
	});
	await click("Refresh from Testnet");
	await curveNotice.waitFor({ state: "detached" });
	await page.getByText(/Preview only · Reflector, Thruput/).waitFor();
	await page.keyboard.press("Escape");
	for (const [name, nextSize] of [
		["Reflector", "10"],
		["Thruput", "11"],
	]) {
		await click(`${name}, preview`);
		const panel = page.getByRole("dialog", { name });
		const land = panel.getByRole("button", { name: `Travel to ${name}` });
		await panel
			.getByText(`Travel to ${name} isn’t enabled`, { exact: false })
			.waitFor();
		assert.equal(await land.count(), 0);
		assert.equal(await panel.locator(".planet-visitors").count(), 0);
		await page.evaluate((size) => {
			document.body.dataset.worlds = size;
		}, nextSize);
		await click("Refresh from Testnet");
		await land.waitFor();
		await panel.locator(".planet-visitors").waitFor();
		await page.keyboard.press("Escape");
	}
	console.log("Passed preview isolation and travel after each map expansion");
	const soroban = page.getByRole("dialog", { name: "Soroban" });
	const delay = page
		.getByRole("status")
		.filter({ hasText: "Testnet sync delayed" });
	const reads = () =>
		page.evaluate(() => Number(document.body.dataset.statusReads));
	const waitForReads = (count: number) =>
		page.waitForFunction(
			(n) => Number(document.body.dataset.statusReads) >= n,
			count,
		);
	const originalReads = await reads();
	await click("Soroban, preview");
	await click("Preview flight");
	await click("Soroban, preview");
	assert.equal(await reads(), originalReads);
	assert.equal(await alert.count(), 0);
	// Fail a periodic read while in flight. Its retry finishes on the reopened planet.
	await click("Preview flight");
	await page.evaluate(() => {
		document.body.dataset.failReads = "1";
	});
	await page.clock.fastForward(60_000);
	await waitForReads(originalReads + 1);
	await click("Soroban, preview");
	await page.clock.fastForward(1600);
	await waitForReads(originalReads + 2);
	assert.equal(await alert.count(), 0);
	assert.equal(await delay.count(), 0);
	await soroban.getByText("Genesis → Soroban").waitFor();
	assert.match(await soroban.innerText(), /95 remaining/);
	// A longer outage is visible without becoming a failed travel alert.
	await page.evaluate(() => {
		document.body.dataset.failReads = "2";
	});
	await page.clock.fastForward(60_000);
	await waitForReads(originalReads + 3);
	await page.clock.fastForward(1600);
	await delay.waitFor();
	assert.equal(await alert.count(), 0);
	assert.equal(await reads(), originalReads + 4);
	assert.match(await page.locator(".hud").innerText(), /100 · Genesis/);
	await page.screenshot({ path: "test-results/soroban-delayed.png" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.screenshot({ path: "test-results/soroban-delayed-desktop.png" });
	await page.clock.fastForward(60_000);
	await delay.waitFor({ state: "hidden" });
	assert.equal(await reads(), originalReads + 5);
	await soroban.getByText("Genesis → Soroban").waitFor();
	// A foreground refresh still reports a read failure. It supersedes any queued retry.
	await page.evaluate(() => {
		document.body.dataset.failReads = "2";
	});
	await page.clock.fastForward(60_000);
	await waitForReads(originalReads + 6);
	await click("Refresh from Testnet");
	await alert.getByText(/Couldn’t read the latest game state/).waitFor();
	await page.clock.fastForward(2000);
	assert.equal(await reads(), originalReads + 7);
	await click("Refresh from Testnet");
	await alert.waitFor({ state: "hidden" });
	assert.equal(await reads(), originalReads + 8);
	assert.equal(
		await page.locator("body").getAttribute("data-registration"),
		null,
	);
	console.log(
		"Passed Soroban preview, read retry, delayed sync and automatic recovery",
	);

	await page.evaluate(() => sessionStorage.removeItem("fixture-player"));
	await page.setViewportSize({ width: 320, height: 640 });
	await page.reload({ waitUntil: "networkidle" });
	await click("Connect wallet");
	await click("Connect Varial");
	await page.evaluate(() => {
		document.body.dataset.confirmRegistration = "yes";
		document.body.dataset.delayProfile = "yes";
	});
	await name.fill("W".repeat(30));
	await register.click();
	await click("Confirm in Varial");
	await welcome.getByText(/Waiting for your Testnet profile/).waitFor();
	assert.equal(await quests.count(), 0);
	assert.ok(await welcome.evaluate((el) => el.scrollWidth <= el.clientWidth));
	await page.keyboard.press("Escape");
	await click("Wallet details");
	assert.equal(await register.count(), 0);
	await page.evaluate(() => {
		delete document.body.dataset.delayProfile;
	});
	await click("Refresh from Testnet");
	await page.getByRole("button", { name: "Open profile" }).waitFor();
	assert.equal(await welcome.count(), 0);
	assert.deepEqual(failures, []);
	console.log(
		"Passed registration welcome, Genesis shortcut, reconnect and delayed profile",
	);
	await page.keyboard.press("Escape");
	// A maximum-length name stays available even when the HUD shortens it.
	assert.equal(await hudName.innerText(), "W".repeat(30));
	assert.equal(await hudName.getAttribute("title"), "W".repeat(30));
	for (const [width, height] of [
		[320, 640],
		[667, 375],
		[721, 640],
		[1024, 768],
		[1440, 900],
	]) {
		await page.setViewportSize({ width, height });
		await page.waitForFunction(() => {
			const hud = document.querySelector(".hud")?.getBoundingClientRect();
			return (
				hud &&
				[...document.querySelectorAll(".world")].every(
					(world) => world.getBoundingClientRect().top >= hud.bottom,
				)
			);
		});
		assert.ok(await hud.evaluate((el) => el.scrollWidth <= el.clientWidth));
		assert.equal(
			await hudName.evaluate((el) => el.scrollWidth > el.clientWidth),
			width < 1440,
		);
		await page.screenshot({ path: `test-results/hud-${width}.png` });
	}
	await hudName.click();
	await profile.getByText("W".repeat(30), { exact: true }).waitFor();
	await page.keyboard.press("Escape");
	await page.setViewportSize({ width: 320, height: 640 });
	await page.route(`${url}/api/rank/guilds?*`, (route) =>
		route.fulfill({ json: { rows: [], ledger: 1, stale: false } }),
	);
	await page.route(`${url}/api/rank/players?*`, (route) =>
		route.fulfill({
			json: {
				rows: [
					{ id: "a", name: "Lummy", rank: 1, score: 1500, level: 6 },
					{ id: "b", name: "FirstLumonaut", rank: 2, score: 500, level: 3 },
					{ id: "c", name: "W".repeat(30), rank: 3, score: 0, level: 1 },
				],
				ledger: 123,
				stale: false,
			},
		}),
	);
	await click("Leaderboard");
	const leaderboard = page.getByRole("dialog", { name: "Leaderboard" });
	await leaderboard
		.getByRole("button", { name: /Lummy 1500 XP Lv\. 6/ })
		.waitFor();
	await leaderboard
		.getByRole("button", { name: /FirstLumonaut 500 XP Lv\. 3/ })
		.waitFor();
	for (const [width, height] of [
		[1440, 900],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		assert.ok(
			await leaderboard.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		// The long name can wrap, but its rank must stay as compact as the others.
		assert.ok(
			await leaderboard
				.locator(".rank-number")
				.evaluateAll(
					(ranks) => new Set(ranks.map((rank) => rank.clientHeight)).size === 1,
				),
		);
		await leaderboard.screenshot({
			path: `test-results/leaderboard-${width}.png`,
		});
	}
	await click("Guilds");
	await leaderboard.getByText("No entries yet.").waitFor();
	assert.equal(await leaderboard.locator(".member-level").count(), 0);
	await page.keyboard.press("Escape");
	console.log("Passed player levels alongside XP on desktop and mobile");
	await click("Guild");
	await click("Create guild");
	const form = page.getByRole("dialog", { name: "Create guild" });
	const guildName = form.getByRole("textbox", { name: "Guild name" });
	const description = form.getByRole("textbox", { name: /Description/ });
	const review = form.getByRole("button", { name: "Review guild creation" });
	const approval = form.getByRole("radio", { name: "By application" });
	const open = form.getByRole("radio", { name: "Open", exact: true });
	await form.getByText(/Up to 50 members/).waitFor();
	assert.match(await form.innerText(), /50 XLM/);
	assert.doesNotMatch(await form.innerText(), /G[A-Z2-7]{55}/);
	assert.ok(await approval.isChecked());
	await review.click();
	await form.getByText("Enter a guild name.").waitFor();
	await guildName.fill("First  Guild");
	await form.getByText(/Use single spaces/).waitFor();
	assert.ok(await review.isDisabled());
	await guildName.fill("AdMiN");
	await form.getByText(/name is reserved/).waitFor();
	await guildName.fill("First Guild");
	await description.fill("First\nGuild");
	await form.getByText(/without line breaks/).waitFor();
	assert.ok(await review.isDisabled());
	await description.fill("x".repeat(160));
	await form.getByText("160/160").waitFor();
	const draft = "The very first guild of Lumonautica";
	await description.fill(draft);
	await open.check();
	await form.getByText(/join immediately without approval/).waitFor();
	await click("Refresh from Testnet");
	await page.locator("dialog").evaluate((el) => {
		el.scrollTop = 0;
	});
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
		[667, 375],
	]) {
		await page.setViewportSize({ width, height });
		await page.mouse.click(5, 5);
		assert.ok(await form.isVisible());
		assert.equal(await guildName.inputValue(), "First Guild");
		assert.equal(await description.inputValue(), draft);
		assert.ok(await open.isChecked());
		assert.ok(await form.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/guild-form-${width}.png` });
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	const quote = page.getByRole("dialog", { name: "Review transaction" });
	await review.click();
	await quote.getByText(/Open · Instant joining/).waitFor();
	await quote.getByText(/Fee recipient · G[A-Z2-7]{55}/).waitFor();
	assert.match(await quote.innerText(), /Creation fee · 50 XLM/);
	assert.doesNotMatch(await quote.innerText(), /500000000|stroops/);
	await page.mouse.click(5, 5);
	assert.ok(await quote.isVisible());
	await page.keyboard.press("Escape");
	await approval.check();
	await form.getByText(/approve or reject/).waitFor();
	await page.screenshot({ path: "test-results/guild-application.png" });
	await review.click();
	await quote.getByText(/By application · Approval required/).waitFor();
	await click("Confirm in Varial");
	await alert.getByText("Testnet rejected the transaction").waitFor();
	assert.equal(await page.getByText("Guild created · Testnet").count(), 0);
	assert.equal(await guildName.inputValue(), "First Guild");
	assert.equal(await description.inputValue(), draft);
	assert.ok(await approval.isChecked());
	await click("Dismiss error");
	await page.evaluate(() => {
		document.body.dataset.guildFee = "0";
	});
	await click("Refresh from Testnet");
	await form.getByText("0 XLM", { exact: true }).waitFor();
	assert.doesNotMatch(await form.innerText(), /spam|nonrefundable/);
	await click("Cancel");
	await click("Create guild");
	assert.equal(await guildName.inputValue(), "");
	await form.getByRole("button", { name: "Close", exact: true }).click();
	assert.equal(await form.count(), 0);
	assert.deepEqual(failures, []);
	console.log(
		"Passed guild validation, draft protection, recruitment modes and payment review",
	);
	// Exercise the real mission log with the in-memory wallet, never signing or broadcasting.
	const land = async (planet: number) => {
		await page.evaluate((id) => {
			const status: Status = JSON.parse(
				sessionStorage.getItem("fixture-player") ?? "null",
			);
			status.location.planet = id;
			sessionStorage.setItem("fixture-player", JSON.stringify(status));
		}, planet);
		await click("Refresh from Testnet");
	};
	const offerReward = async (id: number) => {
		await page.evaluate(
			(rule) => {
				const status: Status = JSON.parse(
					sessionStorage.getItem("fixture-player") ?? "null",
				);
				const visited = rule.id === 7 ? 2047 : rule.id === 3 ? 63 : 9;
				status.location = { planet: 0, visited };
				if (rule.id === 1) status.player.guild = 7;
				status.earned = [
					{
						rule,
						evidence: rule.id === 1 ? 7 : rule.id === 7 ? visited : visited - 1,
						at: Math.floor(Date.now() / 1000),
					},
				];
				sessionStorage.setItem("fixture-player", JSON.stringify(status));
			},
			{ ...local.quests[id - 1], home: 0 },
		);
		await click("Refresh from Testnet");
		await page.getByRole("button", { name: "Claim XP", exact: true }).waitFor();
	};
	const reward = page.getByRole("dialog", { name: "XP claimed" });
	const celebration = reward.getByRole("heading", { name: "Galaxy complete!" });
	await page.setViewportSize({ width: 1440, height: 900 });
	const progress = page.locator(".tx-progress");
	const nextStage = async () => {
		await page
			.locator("body[data-awaiting-stage]")
			.waitFor({ state: "attached" });
		await page.evaluate(() =>
			window.dispatchEvent(new Event("fixture-next-stage")),
		);
	};
	await click("Guild");
	await click("Create guild");
	await guildName.fill("First Guild");
	await review.click();
	await page.evaluate(() => {
		document.body.dataset.confirmGuild = "yes";
	});
	await click("Confirm in Varial");
	await progress.getByText("Guild created · Testnet").waitFor();
	await nextStage();
	await page
		.locator(".toast.float")
		.filter({ hasText: "Guild created · Testnet" })
		.waitFor();
	await page.locator(".log").click();
	await offerReward(2);
	await page.evaluate(() => {
		document.body.dataset.stepTransaction = "yes";
	});
	await click("Claim XP");
	await progress.getByText("Preparing transaction").waitFor();
	await nextStage();
	await progress.getByText("Estimating the fee").waitFor();
	await nextStage();
	await quote.getByText(/Maximum network fee/).waitFor();
	await quote.getByText(/Includes 0\.00001 test XLM for inclusion/).waitFor();
	await click("Confirm in Varial");
	for (const step of [
		"Waiting for Varial",
		"Approved in Varial",
		"Sending to Testnet",
	]) {
		await progress.getByText(step).waitFor();
		await nextStage();
	}
	await progress.getByText("Waiting for Testnet").waitFor();
	assert.equal(await progress.getByRole("link").count(), 0);
	assert.equal(await reward.count(), 0);
	assert.ok(
		await page
			.getByRole("button", { name: "Claim XP", exact: true })
			.isDisabled(),
	);
	await page.clock.fastForward(3000);
	await page.screenshot({ path: "test-results/confirming-1440.png" });
	await page.keyboard.press("Escape");
	await page.locator(".tx-progress.toast").waitFor();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.screenshot({ path: "test-results/confirming-map.png" });
	await page.locator(".log").click();
	await page.clock.fastForward(8000);
	await progress
		.getByRole("status")
		.filter({ hasText: /No need to sign again/ })
		.waitFor();
	const explorerLink = progress.getByRole("link", {
		name: "View on Stellar Expert",
	});
	assert.equal(
		await explorerLink.getAttribute("href"),
		`https://stellar.expert/explorer/testnet/tx/${"ab".repeat(32)}`,
	);
	for (const [width, height] of [
		[390, 844],
		[320, 640],
		[667, 375],
	]) {
		await page.setViewportSize({ width, height });
		const box = await progress.boundingBox();
		assert.ok(
			box &&
				box.x >= 0 &&
				box.y >= 0 &&
				box.x + box.width <= width &&
				box.y + box.height <= height,
		);
		assert.ok(
			await progress.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/confirming-${width}.png` });
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.evaluate(() => {
		delete document.body.dataset.stepTransaction;
	});
	await nextStage();
	await alert.getByText("Testnet rejected the transaction").waitFor();
	assert.equal(await progress.count(), 0);
	assert.equal(await reward.count(), 0);
	console.log(
		"Passed transaction stages, elapsed wait, navigation and rejection without false success",
	);
	await click("Dismiss error");
	await page.evaluate(() => {
		document.body.dataset.confirmClaim = "yes";
	});
	await click("Claim XP");
	await click("Confirm in Varial");
	await reward.getByText("50 / 100 XP").waitFor();
	await reward.getByText("+50 XP", { exact: true }).waitFor();
	await reward.getByText("Visit your first external planet").waitFor();
	assert.match(await reward.innerText(), /G02/);
	assert.doesNotMatch(await reward.innerText(), /guild/i);
	assert.equal(
		await reward.getByRole("progressbar").getAttribute("value"),
		"50",
	);
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
		[667, 375],
	]) {
		await page.setViewportSize({ width, height });
		assert.ok(
			await reward.evaluate(
				(el) =>
					el.scrollWidth <= el.clientWidth &&
					el.scrollHeight <= el.clientHeight,
			),
		);
		await page.screenshot({ path: `test-results/claimed-${width}.png` });
	}
	await click("Continue");
	await click("Refresh from Testnet");
	await page.getByText(/G02 · Easy · Claimed/i).waitFor();
	assert.equal(await reward.count(), 0);
	assert.equal(
		await page.getByRole("button", { name: "Claim XP", exact: true }).count(),
		0,
	);
	await page.setViewportSize({ width: 390, height: 844 });
	const missions = page.getByRole("dialog", { name: "Genesis" });
	const hideCompleted = missions.getByRole("switch", {
		name: "Hide completed",
	});
	const cards = missions.getByRole("article");
	assert.equal(await hideCompleted.isChecked(), false);
	assert.equal(await cards.count(), 7);
	await hideCompleted.press("Space");
	assert.ok(await hideCompleted.isChecked());
	await missions.getByText("1 of 4 completed").waitFor();
	assert.equal(await cards.count(), 6);
	assert.equal(await cards.filter({ hasText: "G02" }).count(), 0);

	// Reopen via the planet after a reload and keep unclaimed rewards actionable.
	await page.reload({ waitUntil: "networkidle" });
	await click("Connect wallet");
	await click("Connect Varial");
	await page.locator(".hud").waitFor();
	await click("Genesis, current location, quests");
	assert.ok(await hideCompleted.isChecked());
	await offerReward(1);
	assert.equal(await cards.count(), 6);
	await cards.filter({ hasText: "G01" }).getByText("Ready to claim").waitFor();
	for (const [width, height] of [
		[1440, 900],
		[320, 640],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		await hideCompleted.evaluate((el) =>
			el.scrollIntoView({ block: "center" }),
		);
		assert.ok(
			await missions.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/mission-filter-${width}.png` });
	}
	await page.evaluate(() => {
		document.body.dataset.confirmClaim = "delayed";
	});
	await click("Claim XP");
	await click("Confirm in Varial");
	await reward.getByText(/Claim confirmed/).waitFor();
	assert.equal(await reward.getByRole("progressbar").count(), 0);
	await page.evaluate(() => {
		delete document.body.dataset.oldProfile;
	});
	await page.clock.fastForward(60_000);
	await reward.getByText(/Level 2 reached/).waitFor();
	await reward.getByText("Guild #7 gained 1 level.").waitFor();
	await page.screenshot({ path: "test-results/claimed-level-up.png" });
	await page.keyboard.press("Escape");
	assert.equal(await reward.count(), 0);
	await missions.getByText("2 of 4 completed").waitFor();
	assert.equal(await cards.count(), 5);
	await offerReward(3);
	await click("Claim XP");
	await click("Confirm in Varial");
	await reward.getByText(/Claim confirmed/).waitFor();
	await click("Continue");
	await page.getByText(/XP claimed. Refresh from Testnet/).waitFor();
	assert.equal(await cards.getByText("Ready to claim").count(), 0);
	assert.equal(
		await page.getByRole("button", { name: "Claim XP", exact: true }).count(),
		0,
	);
	await page.evaluate(() => {
		delete document.body.dataset.oldProfile;
		document.body.dataset.confirmClaim = "yes";
	});
	await click("Refresh from Testnet");
	await missions.getByText("3 of 4 completed").waitFor();
	assert.equal(await cards.count(), 4);
	assert.equal(await missions.getByText(/Exploration complete/).count(), 0);
	const allPlanets = cards.filter({ hasText: "Visit all planets" });
	const shortcut = missions.getByRole("button", {
		name: /G07 · Visit all planets/,
	});
	await shortcut.getByText("6 / 11 visited · +100 XP").waitFor();
	await shortcut.evaluate((el) => el.scrollIntoView({ block: "center" }));
	await page.screenshot({ path: "test-results/genesis-shortcut.png" });
	await shortcut.click();
	assert.ok(await allPlanets.evaluate((el) => document.activeElement === el));
	assert.equal(await allPlanets.count(), 1);
	await allPlanets.getByText("6 / 11 planets visited").waitFor();
	await allPlanets
		.getByText("Still to visit · Soroban, Meridian, Curve, Reflector, Thruput")
		.waitFor();
	assert.equal(
		await allPlanets.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	for (const [width, height] of [
		[1440, 900],
		[320, 640],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		await allPlanets.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(
			await missions.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/quest-all-${width}.png` });
	}
	const readyBadge = allPlanets.getByText("Ready to claim", { exact: true });
	assert.equal(await readyBadge.count(), 0);
	await offerReward(7);
	await readyBadge.waitFor();
	await land(2);
	await allPlanets.getByText("Land on Genesis to claim XP.").waitFor();
	assert.equal(await allPlanets.getByRole("button").count(), 0);
	for (const width of [1440, 320, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await allPlanets.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await readyBadge.isVisible());
		assert.ok(
			await missions.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await allPlanets.screenshot({
			path: `test-results/quest-ready-${width}.png`,
		});
	}
	await land(0);
	await allPlanets.getByRole("button", { name: "Claim XP" }).waitFor();
	assert.ok(await readyBadge.isVisible());
	assert.equal(await allPlanets.getByText(/Land on Genesis/).count(), 0);
	await click("Claim XP");
	await click("Confirm in Varial");
	await reward.getByText("+100 XP", { exact: true }).waitFor();
	await reward.getByText("150 / 200 XP").waitFor();
	await celebration.waitFor();
	await reward.getByText("4 of 4 quests claimed").waitFor();
	await click("Continue");
	await missions.getByText("4 of 4 completed").waitFor();
	assert.equal(await shortcut.count(), 0);
	await missions.getByText(/Exploration complete/).waitFor();
	assert.equal(await cards.count(), 3);
	assert.equal(await cards.filter({ hasText: /Inactive/i }).count(), 3);
	await missions.getByText("Hide completed").click();
	assert.equal(await hideCompleted.isChecked(), false);
	assert.equal(await cards.count(), 7);
	await page.getByText(/G03 · Easy · Claimed/i).waitFor();
	await page.getByText(/G07 · Medium · Claimed/i).waitFor();
	assert.equal(await readyBadge.count(), 0);
	assert.equal(await reward.count(), 0);
	assert.deepEqual(failures, []);
	console.log(
		"Passed XP claims, delayed profile, level-up, guild impact and persistent completed quest filter",
	);
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: /^Blend/ }).click();
	const pilot = page.locator(".blend-quest");
	await pilot.getByText(/XP requires a game contract upgrade/).waitFor();
	const openBlend = pilot.getByRole("link", { name: "Open Blend Testnet" });
	assert.equal(
		await openBlend.getAttribute("href"),
		"https://testnet.blend.capital/",
	);
	assert.equal(await openBlend.getAttribute("rel"), "noopener noreferrer");
	// A connected player automatically sees the current position when opening Blend.
	await pilot.getByText(/No eligible supply found/).waitFor();
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "supplied";
	});
	// Exercise return detection without visiting an external site.
	await openBlend.evaluate((a) =>
		a.addEventListener("click", (e) => e.preventDefault(), { once: true }),
	);
	await openBlend.click();
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await pilot.getByText("Supplied · XLM").waitFor();
	await pilot.getByText("No USDC supplied").waitFor();
	await pilot.getByText("1 of 3 distinct assets supplied").waitFor();
	const claimBlend = pilot.getByRole("button", { name: "Claim XP" });
	assert.equal(await claimBlend.count(), 0);
	const prior = await page.evaluate(() => {
		document.body.dataset.blendActive = "yes";
		return sessionStorage.getItem("fixture-player") ?? "";
	});
	await click("Refresh from Testnet");
	await pilot.getByText(/Travel to Blend first/).waitFor();
	await pilot.getByText("Land on Blend to claim XP.").waitFor();
	assert.equal(await claimBlend.count(), 0);
	await click("View Genesis quests");
	await missions.getByText("4 of 5 completed").waitFor();
	await click("View Blend quest · B01");
	await page.evaluate((saved) => {
		const player: Status = JSON.parse(saved);
		player.location.planet = 2;
		sessionStorage.setItem("fixture-player", JSON.stringify(player));
		document.body.dataset.blendPosition = "unavailable";
	}, prior);
	await click("Refresh from Testnet");
	await click("Check position");
	await pilot.getByText(/Couldn’t verify/).waitFor();
	assert.equal(await claimBlend.count(), 0);
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "supplied";
	});
	await click("Check position");
	await claimBlend.waitFor();
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await pilot.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await pilot.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/blend-quest-${width}.png` });
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await claimBlend.click();
	await page.getByText("Blend supplier · Reward · 50 XP · 5 energy").waitFor();
	await click("Confirm in Varial");
	await reward.getByText(/B01/).waitFor();
	await reward.getByText("+50 XP", { exact: true }).waitFor();
	await click("Continue");
	await pilot.getByText(/XP claimed · Position verified/).waitFor();
	assert.equal(await claimBlend.count(), 0);
	await pilot.getByText("B02 · USDC supplier").waitFor();
	await pilot.getByText("B03 · Diversified supplier").waitFor();
	assert.doesNotMatch(await pilot.innerText(), /B07|Debt free/i);
	// The deployed release still advertises B07. Neither map nor log should count it.
	await page.evaluate(() => {
		document.body.dataset.blendActive = "release2";
		document.body.dataset.blendPosition = "pair";
	});
	await click("Refresh from Testnet");
	await pilot.getByText("1 of 6 completed").waitFor();
	await page.getByText(/10 active quests/).waitFor();
	assert.doesNotMatch(await pilot.innerText(), /B07|Debt free/i);
	await click("View Genesis quests");
	await missions.getByText("5 of 10 completed").waitFor();
	const bonus = missions
		.getByRole("article")
		.filter({ hasText: "Complete your first external DApp quest" });
	await bonus.getByText(/Your Blend claim is recorded/).waitFor();
	assert.equal(await bonus.getByRole("button").count(), 0);
	assert.doesNotMatch(await missions.innerText(), /B07|Debt free/i);
	const usdcGuidance =
		/Blend’s test USDC \(issuer GATA…5V56\).*Circle’s test USDC won’t count/;
	await missions
		.getByRole("article")
		.filter({ hasText: "USDC supplier" })
		.getByText(usdcGuidance)
		.waitFor();
	await click("View Blend quest · B02");
	await page.evaluate(() => {
		document.body.dataset.blendActive = "all";
	});
	await click("Refresh from Testnet");
	await pilot.getByText("1 of 6 completed").waitFor();
	assert.equal(await pilot.locator(".blend-preview").count(), 0);
	const usdc = pilot.getByRole("article", { name: "USDC supplier" });
	await usdc.getByText(usdcGuidance).waitFor();
	const diversity = pilot.getByRole("article", {
		name: "Diversified supplier",
	});
	await click("Check position");
	await diversity.getByText("2 of 3 distinct assets supplied").waitFor();
	assert.equal(
		await diversity.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	await usdc.getByRole("button", { name: "Claim XP" }).click();
	await page.getByText("USDC supplier · Reward · 50 XP · 5 energy").waitFor();
	await click("Confirm in Varial");
	await reward.getByText(/B02/).waitFor();
	await reward.getByText("+50 XP", { exact: true }).waitFor();
	await click("Continue");
	await pilot.getByText("2 of 6 completed").waitFor();
	await pilot.getByText("Hide completed").click();
	assert.equal(await pilot.getByRole("article").count(), 4);
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "diverse";
	});
	await click("Check position");
	await diversity.getByText("3 of 3 distinct assets supplied").waitFor();
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await diversity.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await pilot.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({
			path: `test-results/blend-diversity-${width}.png`,
		});
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await diversity.getByRole("button", { name: "Claim XP" }).click();
	await page
		.getByText("Diversified supplier · Reward · 100 XP · 10 energy")
		.waitFor();
	await click("Confirm in Varial");
	await reward.getByText(/B03/).waitFor();
	await reward.getByText("+100 XP", { exact: true }).waitFor();
	assert.equal(await celebration.count(), 0);
	await click("Continue");
	await pilot.getByText("3 of 6 completed").waitFor();
	const claimMission = async (name: string, code: string, xp: number) => {
		const card = pilot.getByRole("article", { name });
		await card.getByRole("button", { name: "Claim XP" }).click();
		await page.getByText(new RegExp(`${name} · Reward · ${xp} XP`)).waitFor();
		await click("Confirm in Varial");
		await reward.getByText(new RegExp(code)).waitFor();
		await reward.getByText(`+${xp} XP`, { exact: true }).waitFor();
		await click("Continue");
		await card.waitFor({ state: "detached" });
	};
	assert.doesNotMatch(await pilot.innerText(), /B07|Debt free/i);
	const collateral = pilot.getByRole("article", { name: "Collateral ready" });
	await collateral.getByText("1 of 2 collateral assets · XLM").waitFor();
	assert.equal(
		await collateral.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	// Return from a separately opened tab, without following the game link first.
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "pledged";
		window.dispatchEvent(new Event("focus"));
	});
	await collateral.getByText("2 of 2 collateral assets · XLM · USDC").waitFor();
	await collateral.evaluate((el) => el.scrollIntoView({ block: "center" }));
	await page.screenshot({ path: "test-results/blend-pledged.png" });
	await claimMission("Collateral ready", "B05", 50);
	assert.equal(await claimBlend.count(), 0);
	const loan = pilot.getByRole("article", { name: "First loan" });
	await loan.getByText("No eligible loan open.").waitFor();
	const withdrawal = pilot.getByRole("article", { name: "First withdrawal" });
	await withdrawal.getByText(/Still supplied · XLM and USDC/).waitFor();
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "loan";
	});
	// The panel refresh used to reload only the game status, leaving a stale B06.
	await click("Refresh from Testnet");
	await loan.getByText("Borrowed · wBTC").waitFor();
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "unavailable";
	});
	await click("Refresh from Testnet");
	await pilot.getByText(/Couldn’t verify/).waitFor();
	assert.equal(await claimBlend.count(), 0);
	await page.evaluate(() => {
		document.body.dataset.blendPosition = "loan";
	});
	await loan.getByRole("button", { name: /Recheck loan/ }).click();
	await loan.getByText("Borrowed · wBTC").waitFor();
	await withdrawal.getByText(/B04 · Easy · Available/i).waitFor();
	await withdrawal.getByText(/risk of liquidation/).waitFor();
	assert.doesNotMatch(
		await withdrawal.innerText(),
		/Outstanding loan|zero debt/i,
	);
	assert.equal(await claimBlend.count(), 1);
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await loan.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await pilot.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/blend-loan-${width}.png` });
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await claimMission("First loan", "B06", 100);
	await pilot.getByText("5 of 6 completed").waitFor();
	await pilot.getByText("Owed · ≈ 0.0000002 wBTC").waitFor();
	assert.doesNotMatch(await pilot.innerText(), /B07|Debt free|Recheck debt/i);
	assert.equal(await claimBlend.count(), 0);
	await page.setViewportSize({ width: 390, height: 844 });
	await withdrawal.evaluate((el) => el.scrollIntoView({ block: "center" }));
	await page.screenshot({ path: "test-results/blend-withdrawal-mobile.png" });
	await page.setViewportSize({ width: 1440, height: 900 });
	// Closing XLM alone qualifies with unchanged wBTC debt only after the upgrade.
	await page.evaluate(() => {
		document.body.dataset.blendActive = "release2";
		document.body.dataset.blendPosition = "closedWithLoan";
	});
	await click("Refresh from Testnet");
	await withdrawal.getByText(/B04 · Easy · Locked/i).waitFor();
	await withdrawal.getByText("XLM supply closed").waitFor();
	await withdrawal.getByText(/No further withdrawal needed/).waitFor();
	assert.doesNotMatch(
		await withdrawal.innerText(),
		/before withdrawing|risk of liquidation/i,
	);
	await withdrawal.getByText(/Wait for the Testnet upgrade/).waitFor();
	assert.equal(await claimBlend.count(), 0);
	await page.setViewportSize({ width: 390, height: 844 });
	await withdrawal.evaluate((el) => el.scrollIntoView({ block: "center" }));
	await page.screenshot({ path: "test-results/blend-closed-legacy.png" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.evaluate(() => {
		document.body.dataset.blendActive = "all";
	});
	await click("Refresh from Testnet");
	await withdrawal.getByText("XLM supply closed").waitFor();
	await pilot.getByText("Owed · ≈ 0.0000002 wBTC").waitFor();
	await withdrawal.getByText("Ready to claim").waitFor();
	assert.equal(await claimBlend.count(), 1);
	await claimMission("First withdrawal", "B04", 50);
	await pilot.getByText("6 of 6 completed").waitFor();
	assert.equal(await claimBlend.count(), 0);
	await pilot.getByText("Hide completed").click();
	await click("View Genesis quests");
	await missions.getByText("10 of 10 completed").waitFor();
	for (const code of ["B01", "B02", "B03", "B04", "B05", "B06"])
		await missions.getByText(new RegExp(`${code} .*Claimed`, "i")).waitFor();
	// Past awards stay in the profile without changing the active quest totals.
	await page.evaluate(() => {
		const state: Status = JSON.parse(
			sessionStorage.getItem("fixture-player") ?? "null",
		);
		const loan = state.claimed.find((a) => a.rule.id === 13);
		if (!loan) throw Error("Missing B06 fixture");
		state.claimed.push({
			...loan,
			rule: {
				...loan.rule,
				id: 14,
				name: "Debt free",
				description: "Repay all debt.",
			},
		});
		state.player.xp = String(BigInt(state.player.xp) + 100n);
		sessionStorage.setItem("fixture-player", JSON.stringify(state));
	});
	await click("Refresh from Testnet");
	await missions.getByText("10 of 10 completed").waitFor();
	assert.doesNotMatch(await missions.innerText(), /B07|Debt free/i);
	await page.keyboard.press("Escape");
	await click("Wallet details");
	await click("Disconnect");
	assert.equal(await page.locator(".world .completed-label").count(), 0);
	await click("Connect wallet");
	await click("Connect Varial");
	await page
		.getByRole("button", { name: "Genesis, quests completed" })
		.waitFor();
	assert.equal(await reward.count(), 0);
	await click("Planet list");
	assert.equal(await page.locator(".line .completed-label").count(), 2);
	await page.keyboard.press("Escape");
	await click("Profile");
	await profile.getByText(/Debt free · \+100 XP/).waitFor();
	await profile.getByText("Achievements · 11").waitFor();
	await page.keyboard.press("Escape");
	await page
		.getByRole("button", { name: /^Genesis/ })
		.first()
		.click();
	// A new catalog alone cannot unlock G04. Only a contract entitlement can.
	await page.evaluate(
		(rule) => {
			document.body.dataset.externalBonus = JSON.stringify(rule);
		},
		{
			...local.quests[3],
			active: true,
			version: 2,
			description:
				"Claim XP for any Blend quest, then claim this bonus here. Past claims count.",
		},
	);
	await click("Refresh from Testnet");
	await missions.getByText("10 of 11 completed").waitFor();
	assert.equal(await page.locator(".world .completed-label").count(), 0);
	await bonus.getByText(/Blend XP recorded/i).waitFor();
	assert.equal(await bonus.getByRole("button").count(), 0);
	await page.evaluate(() => {
		const status: Status = JSON.parse(
			sessionStorage.getItem("fixture-player") ?? "null",
		);
		const first = status.claimed.find((a) => a.rule.id === 8);
		if (!first) throw Error("Missing B01 fixture");
		status.earned.push({
			rule: JSON.parse(document.body.dataset.externalBonus ?? "null"),
			at: first.at,
			evidence: 4,
		});
		sessionStorage.setItem("fixture-player", JSON.stringify(status));
	});
	await click("Refresh from Testnet");
	await bonus.getByText(/Blend quest verified/).waitFor();
	await bonus.getByText(/Land on Genesis/).waitFor();
	assert.equal(await bonus.getByRole("button").count(), 0);
	await land(0);
	await bonus.getByRole("button", { name: "Claim XP" }).click();
	await page
		.getByText(
			"Complete your first external DApp quest · Reward · 50 XP · 0 energy",
		)
		.waitFor();
	await click("Confirm in Varial");
	await reward.getByText(/G04/).waitFor();
	await reward.getByText("+50 XP", { exact: true }).waitFor();
	await celebration.waitFor();
	await reward.getByText("11 of 11 quests claimed").waitFor();
	for (const [width, height] of [
		[320, 640],
		[1440, 900],
	]) {
		await page.setViewportSize({ width, height });
		assert.ok(
			await reward.evaluate(
				(el) =>
					el.scrollWidth <= el.clientWidth &&
					el.scrollHeight <= el.clientHeight,
			),
		);
		await reward.screenshot({
			path: `test-results/galaxy-complete-${width}.png`,
		});
	}
	await click("Continue");
	await missions.getByText("11 of 11 completed").waitFor();
	await page
		.locator(".world")
		.filter({ hasText: "Blend" })
		.getByText("Completed")
		.waitFor();
	await bonus.getByText(/G04 · Easy · Claimed/i).waitFor();
	assert.equal(await bonus.getByRole("button").count(), 0);
	console.log(
		"Passed G04 inactive, awaiting entitlement, verified and claimed states",
	);
	await page.evaluate((saved) => {
		delete document.body.dataset.externalBonus;
		delete document.body.dataset.blendActive;
		delete document.body.dataset.blendPosition;
		sessionStorage.setItem("fixture-player", saved);
	}, prior);
	await click("Refresh from Testnet");
	await missions.getByText("4 of 4 completed").waitFor();
	console.log(
		"Passed Blend v2.1 preview, return, location, RPC failure, B01–B06, B07 history, filters and one-time XP",
	);
	// Contract order, indexed order and displayed order deliberately differ.
	const [self, leader, moderator, member, former] = [1, 2, 3, 4, 5].map(
		(seed) => StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(seed)),
	);
	await page.evaluate(
		(members) => {
			const status: Status = JSON.parse(
				sessionStorage.getItem("fixture-player") ?? "null",
			);
			status.role = 1;
			sessionStorage.setItem("fixture-player", JSON.stringify(status));
			document.body.dataset.fixtureGuild = JSON.stringify({
				id: 7,
				name: "Test Crew",
				description: "",
				open: false,
				leader: members[0],
				archived: false,
				members,
				score: "16",
				created: 1767225600,
			});
		},
		[leader, self, member, moderator],
	);
	const indexed = [
		{ wallet: former, name: "Former", role: 1, level: 11 },
		{ wallet: moderator, name: "atlas", role: 2, level: 2 },
		{ wallet: leader, name: "Zulu", role: 3, level: 2 },
		{ wallet: member, name: "Vega", role: 1, level: 10 },
	];
	const applicant = {
		wallet: former,
		name: "Lummy",
		role: 0,
		level: 4,
		appliedAt: "2026-12-25T18:24:00Z",
	};
	const guildIndex = {
		members: indexed,
		requests: [applicant],
		stale: false,
		offer: null as string | null,
	};
	await page.route(`${url}/api/guild/7`, (route) =>
		route.fulfill({ json: guildIndex }),
	);
	const badge = page.locator(".application-badge");
	const crown = page.locator(".leadership-badge");
	const applications = page.getByRole("list", { name: "Pending applications" });
	const guildResponse = page.waitForResponse(`${url}/api/guild/7`);
	await click("Refresh from Testnet");
	await page.keyboard.press("Escape");
	await page.setViewportSize({ width: 1440, height: 900 });
	// The index can answer first. Wait for on-chain membership before showing a roster.
	await page.evaluate(() => {
		document.body.dataset.holdRead = "7";
	});
	await click("Guild");
	const roster = page.getByRole("list", { name: "Roster" });
	const profiles = roster.getByRole("button");
	await guildResponse;
	assert.equal(await roster.count(), 0);
	await nextStage();
	await roster.waitFor();
	assert.equal(await badge.count(), 0);
	assert.equal(await applications.count(), 0);
	assert.deepEqual(await profiles.allTextContents(), [
		"VegaMemberLv. 10",
		"atlasModeratorLv. 2",
		`${"W".repeat(30)}MemberLv. 2`,
		"ZuluLeaderLv. 2",
	]);
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await roster.scrollIntoViewIfNeeded();
		assert.ok(await roster.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/roster-${width}.png` });
	}
	const vega = indexed.pop();
	assert.ok(vega);
	await click("Refresh from Testnet");
	await profiles.last().getByText("Level pending").waitFor();
	assert.equal(await profiles.count(), 4);
	await page.route(`${url}/api/history/${self}`, (route) =>
		route.fulfill({ json: [] }),
	);
	const back = profile.getByRole("button", { name: "Back", exact: true });
	const selfRow = profiles.filter({ hasText: "W".repeat(30) });
	const guildDialog = page.getByRole("dialog", { name: "Guild" });
	await selfRow.evaluate((el) => el.scrollIntoView({ block: "center" }));
	const scrollTop = await guildDialog.evaluate((el) => el.scrollTop);
	assert.ok(scrollTop > 0);
	await selfRow.click();
	await profile.getByText(self, { exact: true }).waitFor();
	await profile.getByText("Only indexed events are shown.").waitFor();
	assert.equal(await profile.evaluate((el) => el.scrollTop), 0);
	assert.ok(await back.evaluate((el) => el === document.activeElement));
	await back.press("Enter");
	await roster.waitFor();
	assert.equal(await guildDialog.evaluate((el) => el.scrollTop), scrollTop);
	assert.ok(await selfRow.evaluate((el) => el === document.activeElement));
	// Hold both public reads to prove they start together and can finish independently.
	await page.evaluate((address) => {
		document.body.dataset.holdRead = address;
	}, leader);
	const historyUrl = `${url}/api/history/${leader}`;
	let releaseHistory!: () => void;
	const pending = new Promise<void>((resolve) => {
		releaseHistory = resolve;
	});
	await page.route(historyUrl, async (route) => {
		await pending;
		await route.fulfill({ status: 503 });
	});
	const historyRequest = page.waitForRequest(historyUrl);
	await profiles.filter({ hasText: "Zulu" }).click();
	await historyRequest;
	await nextStage();
	await profile.getByText(leader, { exact: true }).waitFor();
	await profile.getByText("Reading guild history…").waitFor();
	releaseHistory();
	await profile.getByText("History incomplete").waitFor();
	assert.ok(await profile.getByText(leader, { exact: true }).isVisible());
	await back.click();
	await roster.waitFor();
	assert.ok(
		await profiles
			.filter({ hasText: "Zulu" })
			.evaluate((el) => el === document.activeElement),
	);
	await page.keyboard.press("Escape");
	await click("Profile");
	await profile.getByText(self, { exact: true }).waitFor();
	assert.equal(await back.count(), 0);
	// A visitor without a guild must return to the selected guild, not the directory.
	await page.evaluate((address) => {
		const status: Status = JSON.parse(
			sessionStorage.getItem("fixture-player") ?? "null",
		);
		status.player.guild = 0;
		status.role = 0;
		sessionStorage.setItem("fixture-player", JSON.stringify(status));
		const guild = JSON.parse(document.body.dataset.fixtureGuild ?? "null");
		guild.members = guild.members.filter((id: string) => id !== address);
		document.body.dataset.fixtureGuild = JSON.stringify(guild);
	}, self);
	await click("Refresh from Testnet");
	await profile.getByText("Unaffiliated", { exact: true }).waitFor();
	await page.keyboard.press("Escape");
	await page.route(`${url}/api/rank/guilds?*`, (route) =>
		route.fulfill({
			json: {
				rows:
					new URL(route.request().url()).searchParams.get("q") === "Crew"
						? [{ id: "7", name: "Test Crew", score: "16", count: 3, rank: "1" }]
						: [],
				ledger: 123,
				stale: false,
			},
		}),
	);
	await page.route(`${url}/api/history/*`, (route) =>
		route.fulfill({ json: [] }),
	);
	await click("Guild");
	const search = guildDialog.getByRole("textbox", {
		name: "Search active guilds",
	});
	await search.fill("Crew");
	await guildDialog.getByRole("button", { name: /Test Crew/ }).click();
	await guildDialog.getByRole("button", { name: "Apply to join" }).waitFor();
	for (const [name, address] of [
		["Zulu", leader],
		["atlas", moderator],
	]) {
		const row = profiles.filter({ hasText: name });
		await row.click();
		await profile.getByText(address, { exact: true }).waitFor();
		await back.click();
		await guildDialog.getByRole("heading", { name: "Test Crew #7" }).waitFor();
		assert.ok(await row.evaluate((el) => el === document.activeElement));
	}
	await click("All guilds");
	assert.equal(await search.inputValue(), "Crew");
	await guildDialog.getByRole("button", { name: /Test Crew/ }).waitFor();
	assert.deepEqual(failures, []);
	console.log(
		"Passed guild roster levels, parallel reads, profile history errors and roster navigation for members and visitors",
	);
	// Reviewers get the badge even when the Guild panel is closed.
	guildIndex.requests = [];
	indexed.shift();
	indexed.push(vega);
	const zulu = indexed.find((entry) => entry.wallet === leader);
	assert.ok(zulu);
	const changeRole = async (role: number) => {
		zulu.role = role === 3 ? 1 : 3;
		await page.evaluate(
			({ role, self, leader }) => {
				const status: Status = JSON.parse(
					sessionStorage.getItem("fixture-player") ?? "null",
				);
				status.player.guild = 7;
				status.role = role;
				sessionStorage.setItem("fixture-player", JSON.stringify(status));
				const guild = JSON.parse(document.body.dataset.fixtureGuild ?? "null");
				if (!guild.members.includes(self)) guild.members.push(self);
				guild.leader = role === 3 ? self : leader;
				document.body.dataset.fixtureGuild = JSON.stringify(guild);
			},
			{ role, self, leader },
		);
		await click("Refresh from Testnet");
	};
	const initialRoster = page.waitForResponse(`${url}/api/guild/7`);
	await changeRole(3);
	await initialRoster;
	await page.keyboard.press("Escape");
	assert.equal(await badge.count(), 0);
	guildIndex.requests.push(applicant);
	await page.clock.fastForward(20_000);
	await badge.waitFor();
	assert.equal(await badge.textContent(), "1");
	const guildTab = page.getByRole("button", { name: "Guild", exact: true });
	assert.equal(
		await guildTab.getAttribute("aria-description"),
		"1 pending guild application",
	);
	for (const [width, height] of [
		[1440, 900],
		[768, 1024],
		[390, 844],
		[320, 640],
		[667, 375],
	]) {
		await page.setViewportSize({ width, height });
		assert.ok(
			await badge.evaluate((el) => {
				const rect = el.getBoundingClientRect();
				return (
					rect.top >= 0 &&
					rect.bottom <= innerHeight &&
					rect.right <= innerWidth
				);
			}),
		);
		await page.screenshot({ path: `test-results/guild-badge-${width}.png` });
	}
	await guildTab.click();
	const applicantRow = applications.getByRole("button", { name: /^Lummy/ });
	await applicantRow.getByText("Lv. 4").waitFor();
	assert.equal(
		await applicantRow.locator("time").getAttribute("datetime"),
		applicant.appliedAt,
	);
	assert.match(
		await applicantRow.locator("time").innerText(),
		/^Applied .*2026/,
	);
	for (const name of ["Approve Lummy", "Reject Lummy"])
		assert.ok(await applications.getByRole("button", { name }).isEnabled());
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await applications.scrollIntoViewIfNeeded();
		assert.ok(
			await applications.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/applications-${width}.png` });
	}
	await applicantRow.click();
	await profile.getByText(former, { exact: true }).waitFor();
	await back.click();
	await applications.waitFor();
	assert.ok(await applicantRow.evaluate((el) => el === document.activeElement));
	// Member profiles and their management controls are separate targets.
	const toggles = roster.getByRole("button", { name: /^Actions for / });
	const actions = roster.getByRole("group");
	const vegaToggle = roster.getByRole("button", { name: "Actions for Vega" });
	const atlasToggle = roster.getByRole("button", { name: "Actions for atlas" });
	assert.equal(await toggles.count(), 3);
	assert.equal(await actions.count(), 0);
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
	]) {
		await page.setViewportSize({ width, height });
		await roster.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await roster.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/roster-compact-${width}.png` });
		await vegaToggle.click();
		assert.equal(await vegaToggle.getAttribute("aria-expanded"), "true");
		assert.deepEqual(await actions.getByRole("button").allTextContents(), [
			"Promote moderator",
			"Offer leadership",
			"Remove member",
		]);
		assert.ok(await roster.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/roster-actions-${width}.png` });
		await atlasToggle.press("Enter");
		assert.equal(await vegaToggle.getAttribute("aria-expanded"), "false");
		assert.equal(await actions.count(), 1);
		assert.deepEqual(await actions.getByRole("button").allTextContents(), [
			"Demote moderator",
			"Offer leadership",
		]);
		await atlasToggle.press("Space");
		assert.equal(await actions.count(), 0);
	}
	await vegaToggle.click();
	await roster.getByRole("button", { name: /^Vega/ }).click();
	await profile.getByText(member, { exact: true }).waitFor();
	await back.click();
	await actions.waitFor();
	assert.equal(await vegaToggle.getAttribute("aria-expanded"), "true");
	guildIndex.stale = true;
	await page.clock.fastForward(20_000);
	await guildDialog.getByText(/Application updates delayed/).waitFor();
	assert.equal(await badge.count(), 0);
	guildIndex.stale = false;
	await changeRole(2);
	await badge.waitFor();
	await atlasToggle.waitFor({ state: "detached" });
	assert.equal(await toggles.count(), 1);
	assert.equal(await actions.count(), 0);
	await vegaToggle.click();
	assert.deepEqual(await actions.getByRole("button").allTextContents(), [
		"Remove member",
	]);
	guildIndex.requests = [];
	await page.clock.fastForward(20_000);
	await badge.waitFor({ state: "detached" });
	assert.equal(await applications.count(), 0);
	guildIndex.requests.push(applicant);
	await page.clock.fastForward(20_000);
	await badge.waitFor();
	// A moderator can receive both badges. Keep the application count separate.
	const offerTo = async (target: string | null) => {
		guildIndex.offer = target;
		await page.evaluate((offer) => {
			const guild = JSON.parse(document.body.dataset.fixtureGuild ?? "null");
			document.body.dataset.fixtureGuild = JSON.stringify({ ...guild, offer });
		}, target);
		await page.clock.fastForward(20_000);
	};
	await page.keyboard.press("Escape");
	await offerTo(self);
	await crown.waitFor();
	assert.equal(await badge.textContent(), "1");
	assert.equal(
		await guildTab.getAttribute("aria-description"),
		"Leadership offered to you · 1 pending guild application",
	);
	for (const [width, height] of [
		[1440, 900],
		[768, 1024],
		[320, 640],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		assert.ok(await crown.locator("svg").isVisible());
		const left = await crown.boundingBox(),
			right = await badge.boundingBox();
		assert.ok(left && right && left.x + left.width <= right.x);
		await page.screenshot({ path: `test-results/guild-offer-${width}.png` });
	}
	await guildTab.click();
	const accept = guildDialog.getByRole("button", { name: "Accept leadership" });
	await accept.waitFor();
	await page.screenshot({ path: "test-results/guild-offer-panel.png" });
	guildIndex.stale = true;
	await page.clock.fastForward(20_000);
	await crown.waitFor({ state: "detached" });
	assert.equal(await badge.count(), 0);
	guildIndex.stale = false;
	await page.clock.fastForward(20_000);
	await crown.waitFor();
	await changeRole(1);
	await badge.waitFor({ state: "detached" });
	assert.equal(await applications.count(), 0);
	await roster.waitFor();
	assert.equal(await toggles.count(), 0);
	assert.equal(await actions.count(), 0);
	await crown.waitFor();
	assert.equal(
		await guildTab.getAttribute("aria-description"),
		"Leadership offered to you",
	);
	await offerTo(member);
	await crown.waitFor({ state: "detached" });
	await accept.waitFor({ state: "detached" });
	await offerTo(self);
	await crown.waitFor();
	await accept.waitFor();
	await offerTo(null);
	await crown.waitFor({ state: "detached" });
	await accept.waitFor({ state: "detached" });
	assert.equal(await guildTab.getAttribute("aria-description"), null);
	console.log(
		"Passed recipient-only leadership offers, simultaneous applications, stale updates, reassignment and cancellation",
	);
	console.log(
		"Passed compact roster, keyboard controls, profile return and role-specific member actions",
	);
	guildIndex.requests.push({
		...applicant,
		wallet: StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(6)),
		name: "Nova",
		appliedAt: "",
	});
	await changeRole(3);
	await applications.getByText("Application time unavailable").waitFor();
	assert.equal(await badge.textContent(), "2");
	// A ledger upgrade preserves prior guild claims and activates mentorship.
	const contacts = [leader, moderator, member, former].map((wallet, i) => ({
		wallet,
		name: ["Zulu", "Atlas", "V".repeat(30), "Lummy"][i],
		level: i + 2,
		request: i + 1,
		active: i < 3,
		at: "2026-12-25T18:24:00Z",
	}));
	const links = {
		pending: 1,
		total: 0,
		outgoing: contacts.slice(0, 3),
		inbox: contacts.slice(3),
		learners: [],
		stale: false,
	};
	await page.route(`${url}/api/mentorship/**`, (route) =>
		route.fulfill({
			json: route.request().url().includes(self)
				? links
				: { ...links, pending: 0, inbox: [], outgoing: [] },
		}),
	);
	await page.evaluate(
		(rule) => {
			document.body.dataset.meridian = "yes";
			document.body.dataset.confirmClaim = "yes";
			const status: Status = JSON.parse(
				sessionStorage.getItem("fixture-player") ?? "null",
			);
			status.location.planet = 0;
			status.earned = [{ rule, evidence: 128, at: status.time }];
			sessionStorage.setItem("fixture-player", JSON.stringify(status));
		},
		local.quests.find((q) => q.id === 15) as (typeof local.quests)[number],
	);
	await click("Refresh from Testnet");
	await page.keyboard.press("Escape");
	const profileBadge = page
		.getByRole("button", { name: "Profile", exact: true })
		.locator(".application-badge");
	await profileBadge.waitFor();
	assert.equal(await profileBadge.textContent(), "1");
	await click("Profile");
	const graph = profile.locator(".mentor-map");
	await graph.getByText("Mentors · 3 / 3").waitFor();
	assert.equal(await graph.getByText("Lummy").count(), 0);
	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await graph.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await profile.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/mentorship-${width}.png` });
	}
	await graph.getByText("Zulu").click();
	await profile.getByText(leader, { exact: true }).waitFor();
	await profile.getByText("This Lumonaut is your mentor.").waitFor();
	links.outgoing.shift();
	await page.clock.fastForward(20_000);
	await click("Request mentorship");
	await quote.getByText(/Mentorship activity is public/).waitFor();
	await quote.getByText(new RegExp(leader)).waitFor();
	await page.keyboard.press("Escape");
	await back.click();
	for (const action of ["Accept", "Decline"]) {
		await click(action);
		await quote.getByText(/Mentorship activity is public/).waitFor();
		await quote
			.getByText(action === "Accept" ? /Accept mentorship/ : /Decline request/)
			.waitFor();
		await page.keyboard.press("Escape");
	}
	links.stale = true;
	await page.clock.fastForward(20_000);
	await profileBadge.waitFor({ state: "detached" });
	await page.keyboard.press("Escape");
	await click("Genesis, current location, quests completed");
	await cards.filter({ hasText: "M02" }).getByText("Ready to claim").waitFor();
	await missions.getByText(/Land on Meridian/).waitFor();
	assert.equal(
		await missions.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	await click("View Meridian quest · M02");
	const meridianSheet = page.getByRole("dialog", { name: "Meridian" });
	await meridianSheet.getByText(/Land on Meridian/).waitFor();
	assert.equal(
		await meridianSheet.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	await land(7);
	await click("Claim XP");
	await click("Confirm in Varial");
	await reward.getByText(/M02/).waitFor();
	await reward.getByText("+50 XP", { exact: true }).waitFor();
	await click("Continue");
	await meridianSheet.getByText("2 of 2 completed").waitFor();
	// M01 and M02 are internal missions. G04 needs a verified Blend claim.
	await page.evaluate(
		(rule) => {
			document.body.dataset.externalBonus = JSON.stringify(rule);
			document.body.dataset.blendActive = "all";
		},
		{ ...local.quests[3], active: true, version: 2 },
	);
	await land(0);
	await click("View Genesis quests");
	await bonus.getByText(/G04 · Easy · Requires Blend XP/i).waitFor();
	await bonus.getByText(/Meridian’s guild and mentorship/).waitFor();
	assert.equal(
		await bonus.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await bonus.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(
			await missions.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/g04-meridian-${width}.png` });
	}
	await click("View Blend quests");
	await page.getByRole("dialog", { name: "Blend" }).waitFor();
	await pilot.getByText("0 of 6 completed").waitFor();
	console.log(
		"Passed G04 guidance after both Meridian quests and navigation to Blend",
	);
	console.log(
		"Passed mentorship graph, notification, public review, legacy award and on-planet XP",
	);
	await page.keyboard.press("Escape");
	await click("Profile");
	const contactBox = profile.locator(".guild-contacts");
	await contactBox.getByText(/sharing is unavailable/).waitFor();
	assert.equal(await contactBox.getByRole("button").count(), 0);
	await page.route(`${url}/api/config`, (route) =>
		route.fulfill({
			json: {
				contract: "fixture",
				hash: "0".repeat(64),
				contacts: true,
				soroban: true,
			},
		}),
	);
	await page.evaluate((address) => {
		document.body.dataset.contactFixture = address;
	}, self);
	const savedHandles = { telegram: "", discord: "", share: false };
	let saves = 0;
	await page.route(`${url}/api/contacts/read`, (route) => {
		const { wallet } = route.request().postDataJSON();
		if (wallet === self) return route.fulfill({ json: savedHandles });
		if (wallet === leader)
			return route.fulfill({
				json: {
					telegram: "@sample_member",
					discord: "sample.member",
					share: true,
				},
			});
		return route.fulfill({ status: 403 });
	});
	await page.route(`${url}/api/contacts/save`, (route) => {
		const data = route.request().postDataJSON();
		assert.equal(data.wallet, self);
		assert.equal(data.guild, 7);
		assert.equal(typeof data.generation, "number");
		Object.assign(savedHandles, {
			telegram: data.telegram,
			discord: data.discord,
			share: data.share,
		});
		saves++;
		return route.fulfill({ json: { ok: true } });
	});
	await click("Refresh from Testnet");
	await click("Manage guild contacts");
	const warning = contactBox.getByText(/can’t confirm they’re accurate/);
	await warning.waitFor();
	const tg = contactBox.getByLabel("Telegram username");
	await tg.fill("https://example.invalid");
	await click("Share with guild #7");
	await page.getByText("Check your usernames").waitFor();
	assert.equal(saves, 0);
	await click("Dismiss error");
	await tg.fill(" @example_player ");
	await contactBox.getByLabel("Discord username").fill("example.player");
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await contactBox.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(await profile.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.screenshot({ path: `test-results/contacts-owner-${width}.png` });
	}
	await click("Share with guild #7");
	await contactBox.getByText("Manage guild contacts").waitFor();
	assert.deepEqual(savedHandles, {
		telegram: "@example_player",
		discord: "example.player",
		share: true,
	});
	await click("Manage guild contacts");
	await click("Stop sharing");
	await contactBox.getByText("Manage guild contacts").waitFor();
	assert.equal(savedHandles.share, false);
	await click("Manage guild contacts");
	await click("Delete contacts");
	await contactBox.getByText("Manage guild contacts").waitFor();
	assert.deepEqual(savedHandles, { telegram: "", discord: "", share: false });
	await page.keyboard.press("Escape");
	await click("Guild");
	await profiles.filter({ hasText: "Zulu" }).click();
	await click("View guild contacts");
	await warning.waitFor();
	await contactBox.getByText("@sample_member").waitFor();
	await contactBox.getByText("sample.member").waitFor();
	assert.equal(await contactBox.getByRole("textbox").count(), 0);
	await contactBox.evaluate((el) => el.scrollIntoView({ block: "center" }));
	await page.screenshot({ path: "test-results/contacts-member.png" });
	await page.clock.fastForward(30_000);
	await contactBox.getByText("View guild contacts").waitFor();
	assert.equal(await contactBox.getByText("@sample_member").count(), 0);
	await page.keyboard.press("Escape");
	console.log(
		"Passed guild-only username sharing, warnings, edit controls, deletion and automatic hiding",
	);
	await page.evaluate(() => {
		document.body.dataset.pilotRules = JSON.stringify(
			["First Deployment", "Contract Explorer", "Contract Architect"].map(
				(name, i) => ({
					id: 16 + i,
					home: 6,
					active: true,
					version: 1,
					difficulty: [2, 1, 3][i],
					min_level: [2, 1, 3][i],
					xp: [100, 50, 150][i],
					energy: [10, 5, 15][i],
					name,
					description: [
						"Deploy a Wasm contract directly from your Testnet wallet. Uploading code alone does not count.",
						"Make a direct Blend v2.1 Testnet transaction, such as supplying test XLM.",
						"Claim S01 and upgrade that same contract to different Wasm using the same wallet.",
					][i],
				}),
			),
		);
		document.body.dataset.confirmClaim = "yes";
	});
	let checks = 0;
	await page.route(`${url}/api/soroban/verify`, (route) => {
		const data = route.request().postDataJSON();
		assert.deepEqual(data, { wallet: self, id: 17, tx: "ab".repeat(32) });
		checks++;
		if (checks === 1)
			return route.fulfill({
				status: 422,
				json: { error: "Testnet transaction not found." },
			});
		if (checks === 2)
			return route.fulfill({
				status: 503,
				json: { error: "Verification unavailable" },
			});
		return route.fulfill({
			json: {
				signature: "cd".repeat(64),
				proof: {
					tx: data.tx,
					issued: 20,
					expires: 140,
					ledger: 17,
					at: 117,
					salt: "00".repeat(32),
					target: "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q",
				},
			},
		});
	});
	await click("Profile");
	await land(0);
	await page.keyboard.press("Escape");
	await click("Genesis, current location, quests");
	await click("View Soroban quest · S02");
	const technical = page.getByRole("dialog", { name: "Soroban" });
	const explorer = technical
		.locator("article")
		.filter({ hasText: "Contract Explorer" });
	await explorer.getByText(/Land on Soroban/).waitFor();
	assert.equal(await technical.getByRole("textbox").count(), 0);
	await land(6);
	const hashField = explorer.getByLabel("S02 · Testnet transaction hash");
	const checkTx = explorer.getByRole("button", { name: "Verify transaction" });
	await hashField.fill("invalid");
	await checkTx.click();
	await explorer.getByText(/64 hexadecimal/).waitFor();
	assert.equal(checks, 0);
	await hashField.fill("AB".repeat(32));
	await checkTx.click();
	await explorer.getByText("Testnet transaction not found.").waitFor();
	await checkTx.click();
	await explorer
		.getByRole("alert")
		.filter({ hasText: /same hash/ })
		.waitFor();
	assert.equal(await hashField.inputValue(), "AB".repeat(32));
	assert.equal(
		await explorer.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	await checkTx.click();
	await explorer.getByText(/Verified · Ledger 17/).waitFor();
	await hashField.fill("ab".repeat(32));
	assert.equal(
		await explorer.getByRole("button", { name: "Claim XP" }).count(),
		0,
	);
	await checkTx.click();
	await explorer.getByText(/Verified · Ledger 17/).waitFor();
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await explorer.evaluate((el) => el.scrollIntoView({ block: "center" }));
		assert.ok(
			await technical.evaluate((el) => el.scrollWidth <= el.clientWidth),
		);
		await page.screenshot({ path: `test-results/soroban-${width}.png` });
	}
	await explorer.getByRole("button", { name: "Claim XP" }).click();
	const reviewProof = page.getByRole("dialog", { name: "Review transaction" });
	await reviewProof.getByText(/Contract Explorer · Reward · 50 XP/).waitFor();
	assert.ok((await reviewProof.innerText()).includes("ab".repeat(32)));
	assert.ok(!(await reviewProof.innerText()).includes("cd".repeat(64)));
	await click("Confirm in Varial");
	await reward.getByText(/S02/).waitFor();
	await click("Continue");
	await technical.getByText("1 of 3 completed").waitFor();
	await page.keyboard.press("Escape");
	console.log(
		"Passed Soroban verification, on-planet review, stale receipt clearing and XP feedback",
	);
	await page.evaluate(() => {
		const status: Status = JSON.parse(
			sessionStorage.getItem("fixture-player") ?? "null",
		);
		status.player.energy = 100;
		status.player.xp = "300";
		status.level = 3;
		sessionStorage.setItem("fixture-player", JSON.stringify(status));
		document.body.dataset.needsLine = "yes";
		document.body.dataset.pilotRules = JSON.stringify(
			[
				"First swap",
				"Liquidity provider",
				"Aquarius trader",
				"Ocean of liquidity",
			].map((name, i) => ({
				id: 19 + i,
				home: i < 2 ? 1 : 3,
				active: true,
				version: 1,
				difficulty: 1 + (i % 2),
				min_level: 1 + (i % 2),
				xp: i % 2 ? 100 : 50,
				energy: i % 2 ? 10 : 5,
				name,
				description:
					i % 2 ? "Add liquidity." : "Swap test XLM for Blend test USDC.",
			})),
		);
	});
	const verified: number[] = [];
	await page.route(`${url}/api/soroban/verify`, (route) => {
		const data = route.request().postDataJSON();
		assert.ok([19, 20, 21, 22].includes(data.id));
		assert.deepEqual(data, {
			wallet: self,
			id: data.id,
			tx: data.id.toString(16).repeat(32),
		});
		verified.push(data.id);
		return route.fulfill({
			json: {
				signature: "cd".repeat(64),
				proof: {
					tx: data.tx,
					issued: 30,
					expires: 150,
					ledger: data.id,
					at: 120 + data.id,
					salt: "00".repeat(32),
					target: dexTarget(data.id),
				},
			},
		});
	});
	for (const [planet, home, code] of [
		["Soroswap", 1, "SW"],
		["Aquarius", 3, "A"],
	] as const) {
		await click("Profile");
		await land(0);
		await page.keyboard.press("Escape");
		await click("Genesis, current location, quests");
		await click(`View ${planet} quest · ${code}01`);
		const exchange = page.getByRole("dialog", { name: planet });
		await exchange
			.getByText(`Land on ${planet} to trade and claim XP.`)
			.first()
			.waitFor();
		assert.equal(
			await exchange.getByRole("button", { name: "Review swap" }).count(),
			0,
		);
		await land(home);
		if (home === 1) {
			await click("Review swap");
			await reviewProof.getByText("Create USDC trustline").waitFor();
			await click("Confirm in Varial");
			await exchange.getByRole("button", { name: "Review swap" }).waitFor();
			assert.deepEqual(verified, []);
		}
		for (const [i, action] of [
			"Review swap",
			"Review liquidity deposit",
		].entries()) {
			const label = `${code}0${i + 1}`;
			await click(action);
			await reviewProof.getByText("Trade with test assets").waitFor();
			await click("Confirm in Varial");
			const card = exchange.locator("article").filter({ hasText: label });
			await card.getByText(/Ready to claim · Ledger/).waitFor();
			if (label === "SW01") {
				await page.keyboard.press("Escape");
				await click("Soroswap, current location, quests");
				await card.getByText(/Ready to claim · Ledger/).waitFor();
			}
			await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
			assert.ok(
				await exchange.evaluate((el) => el.scrollWidth <= el.clientWidth),
			);
			await page.screenshot({ path: `test-results/dex-${label}.png` });
			await card.getByRole("button", { name: "Claim XP" }).click();
			await reviewProof.getByText(/Reward · (50|100) XP/).waitFor();
			await click("Confirm in Varial");
			await reward.getByText(new RegExp(label)).waitFor();
			await click("Continue");
		}
		await exchange.getByText("2 of 2 completed").waitFor();
		await page.keyboard.press("Escape");
	}
	assert.deepEqual(verified, [19, 19, 20, 21, 22]);
	console.log(
		"Passed exchange trustline, on-planet trades, saved proof recovery and four XP claims",
	);
	await click("Wallet details");
	await click("Disconnect");
	await badge.waitFor({ state: "detached" });
	await page.clock.fastForward(20_000);
	assert.equal(await badge.count(), 0);
	assert.deepEqual(failures, []);
	console.log(
		"Passed guild application levels, local dates, profile return, role-based polling and stale or cleared counts",
	);
	await page.close();
} finally {
	await browser.close();
	await app.close();
}
