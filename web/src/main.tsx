import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";
import { createRoot } from "react-dom/client";
import {
	useEffectEvent,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { PlanetSheet } from "./PlanetSheet.tsx";
import { Galaxy } from "./Galaxy.tsx";
import { theme } from "./Globe.tsx";
import { Control, Icon } from "./Art.tsx";
import {
	type Act,
	type Network,
	type Status,
	local,
	type Atlas,
	short,
	threshold,
	shortest,
	friendly,
	notice,
	xlm,
} from "./game.ts";
import { Community } from "./Community.tsx";
import type { Quote } from "./wallet.ts";
const pages = ["Galaxy", "Guild", "Leaderboard", "Profile"] as const;
type Page =
	(typeof pages)[number] | "Planets" | "How to play" | "Wallet" | "Planet";
function Sheet({
	title,
	back,
	close,
	children,
}: {
	title: string;
	back?: () => void;
	close: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		el.showModal();
		return () => el.close();
	}, []);
	return (
		<dialog
			aria-label={title}
			ref={ref}
			onCancel={close}
			onKeyDown={(e) => {
				if (e.key === "Escape") close();
			}}
			onClick={(e) => {
				if (e.target === ref.current) close();
			}}
		>
			<div className="sheet">
				<header>
					{back && <Control title="Back" icon="back" onClick={back} />}
					<h2>{title}</h2>
					<Control title="Close" icon="close" onClick={close} />
				</header>
				{children}
			</div>
		</dialog>
	);
}
function App() {
	const [preview, setPreview] = useState<number | null>(null);
	const [reduced, reduce] = useState(
		() => matchMedia("(prefers-reduced-motion: reduce)").matches,
	);
	const [paused, pause] = useState(false);
	const moving = !reduced && !paused;
	useEffect(() => {
		const media = matchMedia("(prefers-reduced-motion: reduce)");
		const change = () => reduce(media.matches);
		media.addEventListener("change", change);
		return () => media.removeEventListener("change", change);
	}, []);
	const [atlas, setAtlas] = useState<Atlas>(local),
		[network, setNetwork] = useState<Network | null>(null);
	const [page, show] = useState<Page>("Galaxy"),
		[planet, pick] = useState(0),
		[wallet, setWallet] = useState(""),
		[status, setStatus] = useState<Status | null>(null);
	const [msg, say] = useState(""),
		[online, setOnline] = useState(navigator.onLine),
		[busy, wait] = useState(false),
		[quote, setQuote] = useState<Quote | null>(null);
	const [viewUser, inspect] = useState(""),
		[viaList, setList] = useState(false),
		[connected, ready] = useState(false);
	const session = useRef(0),
		latest = useRef(0);
	const current = status?.location.planet ?? 0;
	const p = atlas.planets[planet] ?? atlas.planets[0];
	function navigate(panel: Page) {
		setPreview(null);
		show(panel);
		inspect("");
		say("");
		setList(false);
	}
	function select(id: number) {
		setPreview(null);
		pick(id);
		setList(page === "Planets");
		show("Planet");
		say("");
	}
	function logout() {
		setPreview(null);
		session.current++;
		latest.current++;
		setWallet("");
		setStatus(null);
		setQuote(null);
		wait(false);
		inspect("");
		show("Galaxy");
		void import("./wallet.ts").then((w) => w.disconnect()).catch(() => {});
		void fetch("/api/logout", {
			method: "POST",
			headers: { "X-Game": "1" },
		}).catch(() => {});
	}
	async function refresh(address: string, initial = false) {
		const version = ++latest.current,
			token = session.current;
		try {
			const res = await fetch("/api/config", { cache: "no-store" });
			if (
				!res.ok ||
				!res.headers.get("content-type")?.includes("application/json")
			)
				throw Error();
			const config = (await res.json()) as Network | null;
			if (version !== latest.current) return;
			if (
				!initial &&
				network &&
				(network.contract !== config?.contract || network.hash !== config?.hash)
			) {
				logout();
				location.reload();
				return;
			}
			if (config) {
				const sdk = await import("./wallet.ts");
				if (address)
					await sdk.reconcile(config, address).catch((err) => {
						if (session.current === token) say(friendly(err));
					});
				const [data, player] = await Promise.all([
					sdk.read<Atlas>(config, "atlas"),
					address ? sdk.read<Status | null>(config, "status", address) : null,
				]);
				if (version !== latest.current) return;
				if (player && status && player.player.xp !== status.player.xp) {
					const delta = player.level - status.level;
					say(
						`+${BigInt(player.player.xp) - BigInt(status.player.xp)} XP · Level ${player.level} · Guild +${player.player.guild ? delta : 0}`,
					);
				}
				setNetwork(config);
				setAtlas(data);
				setStatus(player ?? null);
			}
		} catch {
			if (version === latest.current && !initial)
				say("Live data unavailable. Reconnect and refresh.");
		} finally {
			if (version === latest.current) ready(true);
		}
	}
	const initialLoad = useEffectEvent(() => refresh("", true));
	const changed = useEffectEvent(() => {
		logout();
		say("Wallet or network changed. Connect again on Testnet.");
	});
	useEffect(() => {
		void initialLoad();
		const update = () => {
			setOnline(navigator.onLine);
			document.body.classList.toggle("paused", document.hidden);
		};
		window.addEventListener("offline", update);
		window.addEventListener("online", update);
		document.addEventListener("visibilitychange", update);
		return () => {
			window.removeEventListener("offline", update);
			window.removeEventListener("online", update);
			document.removeEventListener("visibilitychange", update);
		};
	}, []);
	const updateLedger = useEffectEvent(() => {
		if (network && !busy && !quote && !document.hidden) void refresh(wallet);
	});
	useEffect(() => {
		const timer = setInterval(updateLedger, 60000);
		return () => clearInterval(timer);
	}, []);
	useEffect(() => {
		if (!wallet) return;
		const token = session.current;
		const check = async () => {
			if (document.hidden) return;
			try {
				await (await import("./wallet.ts")).assertWallet(wallet);
			} catch {
				if (token === session.current) changed();
			}
		};
		const timer = setInterval(check, 3000);
		window.addEventListener("focus", check);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", check);
		};
	}, [wallet]);
	async function perform(task: (token: number) => Promise<void>) {
		if (busy) return;
		const token = session.current;
		wait(true);
		say("");
		try {
			await task(token);
		} catch (err) {
			if (token === session.current) say(friendly(err));
		} finally {
			if (token === session.current) wait(false);
		}
	}
	async function connect(token: number) {
		say("Waiting for Varial…");
		const address = await (await import("./wallet.ts")).connect();
		if (token !== session.current) return;
		setWallet(address);
		say("");
		show("Wallet");
		await refresh(address);
	}
	const act: Act = (method, ...args) =>
		void perform(async (token) => {
			if (!network || !wallet || !online)
				return notice("Connect on Testnet to continue.");
			say("Simulating on Testnet…");
			const sdk = await import("./wallet.ts");
			const result = await sdk.prepare(network, wallet, method, args);
			if (token === session.current) {
				say("");
				setQuote(result);
			}
		});
	function confirm() {
		if (!quote || !network) return;
		const q = quote;
		setQuote(null);
		void perform(async (token) => {
			const sdk = await import("./wallet.ts");
			await sdk.submit(
				network,
				wallet,
				q,
				() => session.current === token,
				(message) => {
					if (session.current === token) say(message);
				},
			);
			if (session.current !== token) return;
			say("Confirmed on Testnet.");
			if (q.method === "travel" || q.method === "register") show("Galaxy");
			if (q.method === "create_guild" || q.method === "leave") show("Galaxy");
			await refresh(wallet);
		});
	}
	const energy = status?.player.energy ?? 100;
	const playable = !!network && online && !busy;
	const viewProfile = (a: string) => {
		inspect(a);
		show("Profile");
	};
	const start = (
		<button
			type="button"
			className="primary"
			onClick={() => navigate("Wallet")}
		>
			{wallet ? "Register Lumonaut" : "Connect wallet"}
			<Icon name="arrow" />
		</button>
	);
	const offline = !online ? "Offline · Transactions paused" : null;
	const pending = (
		<div className="note">
			{!connected
				? "Checking Testnet…"
				: !network
					? "Testnet preview · Explore the map and quests. Registration opens when the contract is connected."
					: null}
		</div>
	);
	return (
		<>
			<header className="nav">
				<button
					type="button"
					className="brand"
					onClick={() => navigate("Galaxy")}
				>
					<img alt="" src="/mark.svg" />
					Lumonautica
				</button>
				<nav>
					{pages.map((key) => (
						<button
							type="button"
							key={key}
							aria-current={
								page === key ||
								(key === "Galaxy" &&
									!pages.includes(page as (typeof pages)[number]))
									? "page"
									: undefined
							}
							onClick={() => navigate(key)}
						>
							<Icon name={key} size={19} />
							{key}
						</button>
					))}
				</nav>
				<div
					className="network"
					title={
						network ? "Stellar Testnet" : "Testnet preview · Mainnet disabled"
					}
				>
					<i />
					Testnet
				</div>
				<button
					type="button"
					className="primary connect"
					aria-label={wallet ? "Wallet details" : "Connect wallet"}
					onClick={() => navigate("Wallet")}
				>
					<Icon name="wallet" />
					<span>{wallet ? short(wallet) : "Connect wallet"}</span>
				</button>
			</header>
			{status && (
				<button
					type="button"
					className="float hud"
					onClick={() => navigate("Profile")}
				>
					Lv. {status.level} ·{" "}
					{BigInt(status.player.xp) - threshold(status.level)}/
					{threshold(status.level + 1) - threshold(status.level)} XP{" "}
					<Icon name="energy" size={14} />
					{energy} · {atlas.planets[current].name}{" "}
					{status.player.guild > 0 && ` · Guild #${status.player.guild}`}
				</button>
			)}
			<Galaxy
				preview={preview}
				endPreview={() => setPreview(null)}
				moving={moving}
				toggleMotion={reduced ? undefined : () => pause(!paused)}
				atlas={atlas}
				status={status}
				selected={page === "Planet" ? planet : null}
				select={select}
				list={() => navigate("Planets")}
				help={() => navigate("How to play")}
				scope={network?.contract ?? "local"}
			/>
			{page !== "Galaxy" && (
				<Sheet
					key={page + planet}
					title={page === "Planet" ? p.name : page}
					close={() => show("Galaxy")}
					back={
						page === "Planet" && viaList ? () => navigate("Planets") : undefined
					}
				>
					<section>
						{page === "How to play" && (
							<>
								<h3>Discover Stellar Together.</h3>
								<p>
									Start at Genesis. Register a Lumonaut, visit five different
									worlds and claim XP to reach level 2. Join an open guild for
									free to contribute your full level.
								</p>
								<p>
									Each hop costs 5 energy. One energy returns every six minutes.
									Only your final stop counts as a visit.
								</p>
								<p>
									Choose any destination and select Preview flight to see its
									route for free. Previews spend no energy and record no visits
									or XP. The three launch quests end at 150 XP and level 2.
									Network fees can apply.
								</p>
								<p>
									Pan with arrow keys, zoom with + or −, and press Home to
									recenter. Use the planet list for keyboard navigation.
								</p>
								<button
									className="primary"
									type="button"
									onClick={() => select(0)}
								>
									Explore Genesis
								</button>
								{!network && pending}
							</>
						)}
						{page === "Wallet" && (
							<>
								{!network && pending}
								<h3>Stellar Testnet</h3>
								<p>
									Mainnet is disabled. Testnet resets can erase progress. Use a
									separate test account.
								</p>
								{!wallet ? (
									<>
										<p>
											Connect the Varial desktop extension to access your
											Lumonaut. Never share a secret key or recovery phrase.
										</p>
										<button
											type="button"
											disabled={busy || !online}
											className="primary"
											onClick={() => perform(connect)}
										>
											<Icon name="wallet" />
											Connect Varial
										</button>
									</>
								) : (
									<>
										<p>{wallet}</p>
										{network && !status && (
											<form
												onSubmit={(e) => {
													e.preventDefault();
													act(
														"register",
														String(
															new FormData(e.currentTarget).get("username"),
														),
													);
												}}
											>
												<label>
													Permanent Lumonaut name
													<input
														required
														name="username"
														minLength={3}
														maxLength={30}
														pattern="[A-Za-z0-9_]{3,30}"
														placeholder="Letters, digits or underscore"
													/>
												</label>
												<p>
													Your address, name, location and game activity will be
													public on-chain.
												</p>
												<button
													type="submit"
													className="primary"
													disabled={!playable}
												>
													Register Lumonaut
												</button>
											</form>
										)}
										{status && (
											<button type="button" onClick={() => navigate("Profile")}>
												Open profile
											</button>
										)}
										<button type="button" onClick={logout}>
											Disconnect
										</button>
									</>
								)}
							</>
						)}
						{page === "Planets" && (
							<button type="button" onClick={() => navigate("How to play")}>
								<Icon name="help" />
								How to play
							</button>
						)}
						{page === "Planets" &&
							atlas.planets.map((world) => (
								<button
									key={world.id}
									type="button"
									className="line"
									style={theme(world.art)}
									onClick={() => select(world.id)}
								>
									<img alt="" src={`/world-${world.art}.webp`} />
									<span>
										{world.name}
										<small>
											{!world.active
												? "Inactive"
												: world.id
													? "Preview"
													: "Genesis quests"}{" "}
											· {shortest(atlas.paths, current, world.id).length - 1}{" "}
											hops
										</small>
									</span>
									<Icon name="chevron" />
								</button>
							))}
						{page === "Planet" && (
							<PlanetSheet
								moving={moving}
								preview={() => {
									navigate("Galaxy");
									setPreview(p.id);
								}}
								{...{
									p,
									atlas,
									status,
									network,
									wallet,
									select,
									act,
									playable,
									pending,
									start,
								}}
							/>
						)}
						{(page === "Guild" ||
							page === "Leaderboard" ||
							page === "Profile") && (
							<Community
								key={page + viewUser}
								{...{
									page,
									viewUser,
									viewProfile,
									atlas,
									status,
									wallet,
									network,
									act,
									playable,
									say,
									start,
								}}
							/>
						)}
						{network && (
							<button
								type="button"
								disabled={busy}
								onClick={() => refresh(wallet)}
							>
								<Icon name="refresh" />
								Refresh from Testnet
							</button>
						)}
					</section>
					{(offline || msg) && (
						<div className="message" role="status">
							{offline ?? msg}
						</div>
					)}
				</Sheet>
			)}
			{quote && (
				<Sheet title="Review transaction" close={() => setQuote(null)}>
					<section>
						<small>Stellar Testnet · {quote.method}</small>
						<h3>{wallet}</h3>
						<p>Game contract · {network?.contract}</p>
						{quote.args.map((a, i) => (
							<p key={String(i)}>
								{quote.labels[i]} ·{" "}
								{Array.isArray(a)
									? a.map((id) => atlas.planets[id].name).join(" → ")
									: String(a)}
							</p>
						))}
						{quote.method === "claim_xp" && (
							<p>
								Reward ·{" "}
								{
									status?.earned.find((item) => item.rule.id === quote.args[0])
										?.rule.xp
								}{" "}
								XP ·{" "}
								{
									status?.earned.find((item) => item.rule.id === quote.args[0])
										?.rule.energy
								}{" "}
								energy
							</p>
						)}
						{quote.method === "travel" && Array.isArray(quote.args[0]) && (
							<p>Travel cost · {(quote.args[0].length - 1) * 5} energy</p>
						)}
						{quote.method === "create_guild" && (
							<p>
								Creation fee · {xlm(String(quote.args[3]))} test XLM ·
								Nonrefundable
							</p>
						)}
						<p>Estimated network fee · {xlm(quote.fee)} test XLM</p>
						<button type="button" className="primary" onClick={confirm}>
							Confirm in Varial
						</button>
					</section>
				</Sheet>
			)}
			{page === "Galaxy" && (offline || msg) && (
				<div role="status" className="toast float">
					{offline ?? msg}
					{!offline && (
						<Control title="Dismiss" icon="close" onClick={() => say("")} />
					)}
				</div>
			)}
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
