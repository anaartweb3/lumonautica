import { chromium } from "playwright";
import assert from "node:assert/strict";
import { application } from "../api/app.ts";
import { mkdir } from "node:fs/promises";
const app = application("http://127.0.0.1:3100");
const url = await app.listen({ host: "127.0.0.1", port: 0 });
await mkdir("test-results", { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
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
		assert.equal(await page.locator(".world").count(), 8);
		assert.equal(await page.locator(".world canvas").count(), 0);
		await button("Soroban, preview").click();
		await page.getByText("Technical · Preview").waitFor();
		const rotation = page.getByRole("slider", { name: "Rotate planet" });
		await rotation.press("ArrowRight");
		assert.equal(await rotation.inputValue(), "2");
		await page.locator(".portrait canvas").waitFor();
		await page.getByText("Genesis → Soroban").waitFor();
		await button("Preview flight").click();
		await page.getByText("Flight preview").waitFor();
		assert.equal(await page.locator(".craft.flying").count(), 0);
		await button("End preview").click();
		await button("Meridian, preview").click();
		await page.getByText("Diplomatic · Preview").waitFor();
		await page.getByText("Genesis → Aquarius → Meridian").waitFor();
		await page.keyboard.press("Escape");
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
		await page.getByText("Offline · Transactions paused").waitFor();
		await page.context().setOffline(false);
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
		await button("Dismiss").click();
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.mouse.move(1, 1);
		await page.waitForFunction(
			() => {
				const globes =
					document.querySelectorAll<HTMLCanvasElement>(".world canvas");
				return (
					globes.length === 8 &&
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
				...document.querySelectorAll(".label,.float,.map-title,.world"),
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
		await button("Resume motion").click();
		const meridian = button("Meridian, preview");
		if (width < 720) await meridian.tap();
		else {
			await meridian.hover();
			if (height > 640)
				await meridian.getByText("2 hops · 10 energy").waitFor();
			await meridian.click();
		}
		await button("Preview flight").click();
		await page.locator(".craft.flying").waitFor();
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
} finally {
	await browser.close();
	await app.close();
}
