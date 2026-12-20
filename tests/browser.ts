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
		assert.equal(await page.locator(".world").count(), 6);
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
		assert.deepEqual(issues, []);
		console.log("Passed", width, height);
		await page.close();
	}
} finally {
	await browser.close();
	await app.close();
}
