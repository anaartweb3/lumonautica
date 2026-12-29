import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";
import { createRoot } from "react-dom/client";
import {
	Activity,
	useEffectEvent,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { PlanetSheet } from "./PlanetSheet.tsx";
import { mentorshipWarning, useMentorship } from "./Mentorship.tsx";
import { Galaxy } from "./Galaxy.tsx";
import { Globe, theme } from "./Globe.tsx";
import { CompletedLabel, Control, Icon } from "./Art.tsx";
import {
	type Act,
	type Feedback,
	type Network,
	type Quest,
	isBlendQuest,
	isDexQuest,
	dexHashKey,
	dexHome,
	type DexId,
	isSorobanQuest,
	questCode,
	questProgress,
	MENTOR_QUEST,
	RETIRED_B07,
	type Status,
	local,
	previewMap,
	type Atlas,
	short,
	threshold,
	shortest,
	friendly,
	problem,
	notice,
	guildFee,
	xlm,
} from "./game.ts";
import { Community, useRoster } from "./Community.tsx";
import { GuildForm } from "./GuildForm.tsx";
import type {
	NetworkName,
	Quote,
	Report,
	TransactionStage,
	WalletProvider,
} from "./wallet.ts";
import { NetworkPicker } from "./NetworkPicker.tsx";
import type { DexQuote } from "./dexTrade.ts";
import { WalletKitPicker } from "./WalletKitPicker.tsx";
import { RegistrationForm } from "./RegistrationForm.tsx";
import {
	confirmations,
	FeedbackBanner,
	ErrorAlert,
	TransactionProgress,
	Welcome,
	ClaimReward,
} from "./Feedback.tsx";
const pages = ["Galaxy", "Guild", "Leaderboard", "Profile"] as const;
const offline = {
	title: "You’re offline",
	detail: "Reconnect to resume Testnet transactions.",
};
const startupDelays = [1500, 5000, 15000, 30000, 60000];
async function readConfig(signal: AbortSignal): Promise<Network | null> {
	const timeout = new AbortController();
	const timer = setTimeout(() => timeout.abort(), 15000);
	try {
		const res = await fetch("/api/config", {
			cache: "no-store",
			signal: AbortSignal.any([signal, timeout.signal]),
		});
		if (
			!res.ok ||
			!res.headers.get("content-type")?.includes("application/json")
		)
			throw res;
		const config = await res.json();
		if (config !== null && (!config?.contract || !config?.hash))
			throw Error("Invalid Testnet configuration");
		return config;
	} finally {
		clearTimeout(timer);
	}
}
type Page =
	| (typeof pages)[number]
	| "Planets"
	| "How to play"
	| "Wallet"
	| "Stellar Wallets Kit"
	| "Connecting"
	| "Switch to Testnet"
	| "Registration complete"
	| "Create guild"
	| "Planet"
	| "Switch network";
type ProfileVisit = {
	id: number;
	address: string;
	trigger: HTMLButtonElement;
	scrollTop: number;
};
function Sheet({
	title,
	success,
	closeOnBackdrop = true,
	back,
	close,
	children,
}: {
	title: string;
	success?: boolean;
	closeOnBackdrop?: boolean;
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
				if (e.key !== "Escape") return;
				// Don't let the browser also cancel the dialog underneath this one.
				e.preventDefault();
				close();
			}}
			onClick={(e) => {
				if (closeOnBackdrop && e.target === ref.current) close();
			}}
		>
			<div className="sheet">
				<header>
					{success && <Icon name="check" size={22} />}
					{back && <Control title="Back" icon="back" onClick={back} />}
					<h2>{title}</h2>
					<Control title="Close" icon="close" onClick={close} />
				</header>
				{children}
			</div>
		</dialog>
	);
}
function reviewValue(quote: Quote, index: number, atlas: Atlas) {
	const value = quote.args[index];
	if (quote.method === "claim_soroban") {
		if (index === 0 && typeof value === "number") return questCode(value);
		if (
			index === 1 &&
			value &&
			typeof value === "object" &&
			!Array.isArray(value)
		)
			return (
				<>
					{value.tx}
					<br />
					Target · {value.target}
					<br />
					Ledger {value.ledger} · Verify again at ledger {value.expires}
				</>
			);
	}
	if (quote.method === "answer_mentor" && index === 2)
		return value ? "Accept mentorship" : "Decline request";
	if (Array.isArray(value))
		return value.map((id) => atlas.planets[id].name).join(" → ");
	if (quote.method === "create_guild" && index === 3) {
		const fee = String(value);
		return BigInt(fee) === 0n
			? "No creation fee"
			: `${guildFee(fee)} · Nonrefundable`;
	}
	if (
		(quote.method === "create_guild" && index === 2) ||
		(quote.method === "recruitment" && index === 1)
	)
		return value
			? "Open · Instant joining"
			: "By application · Approval required";
	return value === "" ? "None" : String(value);
}
function secondsLeft(expires: number) {
	return Math.max(0, expires - Math.floor(Date.now() / 1000));
}
function QuoteApproval({
	walletName,
	expires,
	confirm,
	renew,
}: {
	walletName: string;
	expires: number;
	confirm: () => void;
	renew: () => void;
}) {
	const [seconds, setSeconds] = useState(() => secondsLeft(expires));
	useEffect(() => {
		const timer = setInterval(() => {
			const left = secondsLeft(expires);
			setSeconds(left);
			if (!left) clearInterval(timer);
		}, 1000);
		return () => clearInterval(timer);
	}, [expires]);
	if (!seconds)
		return (
			<>
				<ErrorAlert
					problem={{
						title: "Quote expired",
						detail:
							"Nothing was sent. Get a fresh estimate to review the fee again.",
					}}
				/>
				<button type="button" className="primary" onClick={renew}>
					<Icon name="refresh" /> Get new estimate
				</button>
			</>
		);
	return (
		<>
			<span className="quote-time" data-urgent={seconds <= 20} role="timer">
				Approve in {walletName} within {seconds}s
			</span>
			<button type="button" className="primary" onClick={confirm}>
				Confirm in {walletName}
			</button>
		</>
	);
}
function App() {
	const [mode, setMode] = useState<NetworkName>("Testnet");
	const [paused, pause] = useState(false);
	// Remount to keep all player data, dialogs and pending actions network-local.
	return (
		<Game
			key={mode}
			mode={mode}
			setMode={setMode}
			paused={paused}
			pause={pause}
		/>
	);
}
function Game({
	mode,
	setMode,
	paused,
	pause,
}: {
	mode: NetworkName;
	setMode: (mode: NetworkName) => void;
	paused: boolean;
	pause: (paused: boolean) => void;
}) {
	const readOnly = mode === "Mainnet";
	const [preview, setPreview] = useState<number | null>(null);
	const [reduced, reduce] = useState(
		() => matchMedia("(prefers-reduced-motion: reduce)").matches,
	);
	const moving = !reduced && !paused;
	useEffect(() => {
		const media = matchMedia("(prefers-reduced-motion: reduce)");
		const change = () => reduce(media.matches);
		media.addEventListener("change", change);
		return () => media.removeEventListener("change", change);
	}, []);
	// Only an explicit null config selects the local Testnet preview. Until the
	// live catalog is ready, keep the map usable without reporting preview XP.
	const [atlas, setAtlas] = useState<Atlas>(local),
		[deployment, setDeployment] = useState<Network | null>(),
		[retryStep, setRetryStep] = useState(0),
		[refreshing, setRefreshing] = useState(false);
	const network = deployment ?? null;
	const loadingTestnet = !readOnly && deployment === undefined;
	const [manualRefresh, setManualRefresh] = useState(0);
	const [page, setPage] = useState<Page>("Galaxy"),
		[planet, pick] = useState(0),
		[wallet, setWallet] = useState(""),
		[provider, setProvider] = useState<WalletProvider>(),
		[registeredName, setRegisteredName] = useState(""),
		// Only a successful lookup returning null should offer registration.
		[profile, setProfile] = useState<Status | null>();
	const status = profile ?? null;
	const walletName = provider?.name ?? "Varial";
	const progress = useMemo(
		() => questProgress(atlas.quests, status?.claimed),
		[atlas.quests, status?.claimed],
	);
	const [reward, setReward] = useState<{
		rule: Quest;
		before: Status;
		completedTotal: number;
		dismissed?: boolean;
	} | null>(null);
	function showReward(rule: Quest, before: Status, catalog: Quest[]) {
		// Only a confirmed claim can finish the galaxy. A profile refresh
		// may lag behind the confirmation or load an already completed game.
		const { finalQuest, active } = questProgress(catalog, before.claimed);
		say("");
		setReward({
			rule,
			before,
			completedTotal: rule.id === finalQuest ? active : 0,
		});
	}
	const syncingClaim =
		reward && !status?.claimed.some((c) => c.rule.id === reward.rule.id)
			? reward.rule.id
			: undefined;
	function dismissReward() {
		setReward(reward && syncingClaim ? { ...reward, dismissed: true } : null);
	}
	const [msg, say] = useState<Feedback>(""),
		[syncIssue, setSyncIssue] = useState<Feedback>(""),
		[online, setOnline] = useState(navigator.onLine),
		[busy, wait] = useState(false),
		[stage, setStage] = useState<{
			name: TransactionStage;
			since: number;
			hash?: string;
		} | null>(null),
		[quote, setQuote] = useState<Quote | DexQuote | null>(null);
	// Blend qualifies during the claim. Genesis awards keep their original earned terms.
	const quotedRule =
		quote?.method === "claim_xp" || quote?.method === "claim_soroban"
			? (status?.earned.find((item) => item.rule.id === quote.args[0])?.rule ??
				(isBlendQuest(quote.args[0]) ||
				isSorobanQuest(quote.args[0]) ||
				isDexQuest(quote.args[0])
					? atlas.quests.find((q) => q.id === quote.args[0] && q.active)
					: undefined))
			: undefined;
	const nextVisit = useRef(1);
	const [visits, setVisits] = useState<ProfileVisit[]>([]),
		[viaList, setList] = useState(false);
	const session = useRef(0),
		activeRead = useRef<AbortController | null>(null);
	const current = status?.location.planet ?? 0;
	const hasMentorship = atlas.quests.some((q) => q.id === MENTOR_QUEST);
	const mentoring = useMentorship(
		hasMentorship && status && !readOnly ? network : null,
		wallet,
	);
	const mentorCount =
		online && !syncIssue && mentoring?.stale === false ? mentoring.pending : 0;
	const profileLabel = mentorCount
		? `${mentorCount} pending mentorship request${mentorCount === 1 ? "" : "s"}`
		: undefined;
	const guildId = !readOnly && wallet && status ? status.player.guild : 0;
	const ownRoster = useRoster(
		network,
		guildId,
		guildId && status ? `${wallet}:${status.player.generation}` : "",
	);
	const notifications =
		online && !syncIssue && ownRoster.data?.stale === false
			? ownRoster.data
			: null;
	const leadershipOffer =
		(status?.role === 1 || status?.role === 2) &&
		notifications?.offer === wallet;
	const applicationCount =
		status?.role === 3 || status?.role === 2
			? (notifications?.requests.length ?? 0)
			: 0;
	const guildLabel =
		[
			leadershipOffer && "Leadership offered to you",
			applicationCount > 0 &&
				`${applicationCount} pending guild application${applicationCount === 1 ? "" : "s"}`,
		]
			.filter(Boolean)
			.join(" · ") || undefined;
	const panel = page === "Connecting" ? "Wallet" : page;
	const creatingGuild = page === "Create guild";
	const activeTab = visits.length
		? "Profile"
		: creatingGuild
			? "Guild"
			: (pages.find((tab) => tab === page) ?? "Galaxy");
	const welcoming = page === "Registration complete";
	const chart = useMemo(() => previewMap(atlas), [atlas]);
	const p = chart.planets[planet] ?? chart.planets[0];
	function destinationInfo(id: number) {
		if (loadingTestnet) return "Preview flight";
		const world = atlas.planets[id];
		if (!world) return "Flight preview only";
		if (!world.active) return "Inactive";
		const quests = progress.planets.get(id);
		if (quests === "completed") return <CompletedLabel />;
		if (!id) return "Genesis quests";
		return quests ? "Quest available" : "Preview";
	}
	function show(panel: Page) {
		setVisits([]);
		setPage(panel);
	}
	function navigate(panel: Page) {
		setPreview(null);
		show(panel);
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
	function clearSession() {
		setPreview(null);
		setSyncIssue("");
		session.current++;
		activeRead.current?.abort();
		activeRead.current = null;
		setRefreshing(false);
		setWallet("");
		setProvider(undefined);
		setRegisteredName("");
		setReward(null);
		setProfile(undefined);
		setQuote(null);
		setStage(null);
		wait(false);
		setVisits([]);
		if (network?.contacts)
			void fetch("/api/logout", {
				method: "POST",
				headers: { "X-Game": "1" },
			}).catch(() => {});
	}
	function logout() {
		clearSession();
		show("Galaxy");
		void import("./wallet.ts")
			.then((w) => w.disconnect(provider))
			.catch(() => {});
	}
	function switchNetwork(target: NetworkName) {
		if (target !== mode) {
			clearSession();
			setMode(target);
		} else {
			navigate("Galaxy");
			if (wallet) say(`${walletName} confirmed ${mode}.`);
		}
	}
	async function refresh(
		address: string,
		trigger: "initial" | "background" | "manual" = "manual",
	) {
		// Online and visibility events can fire together before React renders.
		// Only a manual lookup (e.g. connecting a wallet) may supersede a read.
		if (readOnly || (activeRead.current && trigger !== "manual")) return;
		activeRead.current?.abort();
		const request = new AbortController();
		activeRead.current = request;
		const token = session.current;
		if (loadingTestnet) setRefreshing(true);
		let source = "Game server";
		// Retry independent reads only. Never replay reconciliation or a wallet action.
		async function load<T>(read: () => Promise<T>) {
			try {
				return await read();
			} catch (error) {
				if (
					trigger !== "background" ||
					request !== activeRead.current ||
					(error instanceof Response && error.status < 500) ||
					(error instanceof Error && error.name === "Notice")
				)
					throw error;
				await new Promise((resolve) => setTimeout(resolve, 1500));
				if (
					request !== activeRead.current ||
					!navigator.onLine ||
					document.hidden
				)
					throw error;
				return read();
			}
		}
		try {
			const config = await load(() => readConfig(request.signal));
			if (request !== activeRead.current) return;
			if (
				trigger !== "initial" &&
				network &&
				(network.contract !== config?.contract || network.hash !== config?.hash)
			) {
				clearSession();
				location.reload();
				return;
			}
			if (config) {
				const sdk = await import("./wallet.ts");
				if (request !== activeRead.current) return;
				source = "Testnet";
				const reconciled =
					address &&
					(await sdk.reconcile(config, address).catch((err) => {
						if (request === activeRead.current && session.current === token)
							say(problem(err, "Couldn’t confirm the transaction"));
					}));
				if (request !== activeRead.current) return;
				const [data, player] = await Promise.all([
					load(() => sdk.read<Atlas>(config, "atlas")),
					address
						? load(() => sdk.read<Status | null>(config, "status", address))
						: null,
				]);
				if (request !== activeRead.current) return;
				setSyncIssue("");
				// Filter the catalog once, leaving the player's claim history intact.
				const quests = data.quests.filter((q) => q.id !== RETIRED_B07);
				// A pending submission can settle after the initial confirmation window.
				if (reconciled) {
					const claimed =
						player &&
						status &&
						player.claimed.find(
							(c) =>
								!status.claimed.some(
									(previous) => previous.rule.id === c.rule.id,
								),
						);
					if (claimed && status) {
						showReward(claimed.rule, status, quests);
					} else say("Previous transaction confirmed on Testnet.");
				}
				// Claims may also settle after a timeout, reload or in another tab.
				for (const { rule } of player?.claimed ?? []) {
					if (!isDexQuest(rule.id)) continue;
					try {
						localStorage.removeItem(
							dexHashKey(config.contract, address, rule.id),
						);
					} catch {
						// Storage preferences must never hide confirmed progress.
					}
				}
				setDeployment(config);
				setAtlas({ ...data, quests });
				setProfile(address ? (player ?? null) : undefined);
				return player;
			}
			setDeployment(null);
			setSyncIssue("");
		} catch (error) {
			if (request !== activeRead.current) return;
			if (loadingTestnet) {
				// Don't hammer a rate-limited endpoint or a deployment under review.
				const slow =
					(error instanceof Response &&
						error.status < 500 &&
						error.status !== 408) ||
					(error instanceof Error && error.name === "Notice");
				setRetryStep((previous) =>
					slow
						? startupDelays.length
						: Math.min(previous + 1, startupDelays.length),
				);
				return;
			}
			if (trigger === "background") {
				setSyncIssue(`${source} sync delayed`);
			} else {
				setSyncIssue({
					title: "Live data unavailable",
					detail:
						source === "Testnet"
							? "Couldn’t read the latest game state from Stellar Testnet. Refresh from Testnet to try again."
							: "Couldn’t load the game server configuration. Check the server and try again.",
				});
			}
		} finally {
			if (request === activeRead.current) {
				activeRead.current = null;
				if (loadingTestnet) setRefreshing(false);
			}
		}
	}
	const initialLoad = useEffectEvent(() => {
		if (
			loadingTestnet &&
			!refreshing &&
			!busy &&
			navigator.onLine &&
			!document.hidden
		)
			void refresh(wallet, "initial");
	});
	useEffect(() => {
		if (!loadingTestnet || refreshing || busy) return;
		if (!retryStep) {
			initialLoad();
			return;
		}
		const timer = setTimeout(initialLoad, startupDelays[retryStep - 1]);
		return () => clearTimeout(timer);
	}, [loadingTestnet, refreshing, busy, retryStep]);
	const changed = useEffectEvent((reason: unknown) => {
		// A wallet's disconnect() can act on the newly selected account/network.
		// Invalidate the old local session without revoking a different grant.
		clearSession();
		if (page === "Switch network") return;
		show("Galaxy");
		say({ title: "Wallet disconnected", detail: friendly(reason) });
	});
	useEffect(() => {
		const update = () => {
			setOnline(navigator.onLine);
			document.body.classList.toggle("paused", document.hidden);
			initialLoad();
		};
		window.addEventListener("offline", update);
		window.addEventListener("online", update);
		document.addEventListener("visibilitychange", update);
		return () => {
			activeRead.current?.abort();
			activeRead.current = null;
			window.removeEventListener("offline", update);
			window.removeEventListener("online", update);
			document.removeEventListener("visibilitychange", update);
		};
	}, []);
	const updateLedger = useEffectEvent(() => {
		if (network && online && !busy && !quote && !document.hidden)
			void refresh(wallet, "background");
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
				await (await import("./wallet.ts")).assertWallet(wallet, provider);
			} catch (reason) {
				if (token === session.current) changed(reason);
			}
		};
		const timer = setInterval(check, 3000);
		window.addEventListener("focus", check);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", check);
		};
	}, [wallet, provider]);
	async function perform(
		task: (token: number, report: Report) => Promise<void>,
		failure: string,
	) {
		if (busy || readOnly) return;
		const token = session.current;
		wait(true);
		say("");
		try {
			await task(token, (next, hash) => {
				if (token === session.current)
					setStage({ name: next, since: performance.now(), hash });
			});
		} catch (err) {
			if (token === session.current) say(problem(err, failure));
		} finally {
			if (token === session.current) {
				setStage(null);
				wait(false);
			}
		}
	}
	function startConnection(choice?: WalletProvider) {
		void perform(
			(token) => connect(token, choice),
			`Couldn’t connect to ${choice?.name ?? "Varial"}`,
		);
	}
	function cancelConnection(target: Page) {
		session.current++;
		setProvider(undefined);
		wait(false);
		navigate(target);
	}
	async function connect(token: number, choice?: WalletProvider) {
		setProvider(choice);
		show("Connecting");
		say(`Waiting for ${choice?.name ?? "Varial"}…`);
		let next: Page = choice ? "Stellar Wallets Kit" : "Wallet";
		try {
			const address = await (await import("./wallet.ts")).connect(
				choice,
				() => token === session.current,
			);
			if (token !== session.current) return;
			setWallet(address);
			say("");
			next = (await refresh(address)) ? "Galaxy" : "Wallet";
		} catch (err) {
			if (problem(err, "").code !== "wallet_network_mismatch") {
				if (token === session.current) setProvider(undefined);
				throw err;
			}
			if (token === session.current) {
				say("");
				next = "Switch to Testnet";
			}
		} finally {
			// A slow profile read must not close a panel the player opened manually.
			if (token === session.current)
				setPage((open) => (open === "Connecting" ? next : open));
		}
	}
	function trade(id: DexId) {
		void perform(async (token, report) => {
			if (
				!network?.soroban ||
				!wallet ||
				!online ||
				!status ||
				current !== dexHome(id) ||
				status.claimed.some((c) => c.rule.id === id) ||
				!atlas.quests.some(
					(q) =>
						q.id === id &&
						q.active &&
						q.home === current &&
						q.min_level <= status.level &&
						q.energy <= status.player.energy,
				)
			)
				return notice("Refresh your Testnet quests before trading.");
			report("checking");
			const sdk = await import("./wallet.ts");
			const result = await sdk.prepareTrade(
				network,
				wallet,
				id,
				report,
				provider,
			);
			if (token === session.current) setQuote(result);
		}, "Couldn’t prepare exchange");
	}
	const act: Act = (method, ...args) =>
		void perform(
			async (token, report) => {
				if (!network || !wallet || !online)
					return notice("Connect on Testnet to continue.");
				report("checking");
				const sdk = await import("./wallet.ts");
				const result = await sdk.prepare(
					network,
					wallet,
					method,
					args,
					report,
					provider,
				);
				if (token === session.current) {
					say("");
					setQuote(result);
				}
			},
			method === "register"
				? "Couldn’t start registration"
				: "Couldn’t prepare transaction",
		);
	function confirm() {
		if (!quote || !network) return;
		const q = quote;
		setQuote(null);
		void perform(async (token, report) => {
			const sdk = await import("./wallet.ts");
			await sdk.submit(
				network,
				wallet,
				q,
				() => session.current === token,
				report,
				provider,
			);
			if (session.current !== token) return;
			setStage(null);
			if (quotedRule && status) {
				showReward(quotedRule, status, atlas.quests);
			} else if (q.method === "exchange") {
				say(
					q.trustline
						? "Trustline confirmed. Review your swap when ready."
						: "Exchange confirmed. No need to trade again.",
				);
			} else if (q.method === "register") {
				// The ledger has confirmed the signed name. Profile reads may lag.
				setRegisteredName(String(q.args[0]));
				say("");
				show("Registration complete");
			} else {
				report("syncing");
				const message =
					q.method === "answer_mentor"
						? q.args[2]
							? "Mentorship accepted"
							: "Mentorship request declined"
						: confirmations[q.method];
				say(`${message} · Testnet`);
				if (
					q.method === "travel" ||
					q.method === "create_guild" ||
					q.method === "leave"
				)
					show("Galaxy");
			}
			await refresh(wallet);
		}, "Transaction not confirmed");
	}
	const energy = status?.player.energy ?? 100;
	const playable = !readOnly && !!network && online && !busy;
	function viewProfile(address: string, trigger: HTMLButtonElement) {
		const scrollTop = trigger.closest("dialog")?.scrollTop ?? 0;
		setVisits([
			...visits,
			{ id: nextVisit.current++, address, trigger, scrollTop },
		]);
		say("");
	}
	function backToList() {
		setVisits(visits.slice(0, -1));
		say("");
	}
	// React restores the previous list before paint. Return focus without moving it.
	const previousVisits = useRef<ProfileVisit[]>([]);
	useLayoutEffect(() => {
		const previous = previousVisits.current;
		previousVisits.current = visits;
		const returning = visits.length < previous.length;
		const visit = (returning ? previous : visits).at(-1);
		const dialog = visit?.trigger.closest("dialog");
		if (!visit || !dialog?.isConnected || !dialog.open) return;
		dialog.scrollTop = returning ? visit.scrollTop : 0;
		const focus = returning
			? visit.trigger
			: dialog.querySelector<HTMLButtonElement>("header button");
		focus?.focus({ preventScroll: true });
	}, [visits]);
	const start = readOnly ? (
		<button type="button" onClick={() => navigate("Switch network")}>
			Switch network <Icon name="chevron" />
		</button>
	) : (
		<button
			type="button"
			className="primary"
			onClick={() => navigate("Wallet")}
		>
			{!wallet
				? "Connect wallet"
				: network && profile === null && !registeredName
					? "Register Lumonaut"
					: "View wallet"}
			<Icon name="arrow" />
		</button>
	);
	const startupMessage = !loadingTestnet
		? null
		: !online
			? "Testnet offline"
			: retryStep
				? "Retrying Testnet…"
				: "Loading Testnet…";
	const startupNotice =
		loadingTestnet &&
		online &&
		page !== "Switch network" &&
		page !== "Switch to Testnet" &&
		(retryStep ? (
			<div role="status" className="sync-delay">
				<span>
					<strong>Testnet sync delayed</strong>
					{refreshing ? "Checking again…" : "Retrying automatically."}
				</span>
				<button
					type="button"
					className="retry-startup"
					disabled={busy || refreshing}
					onClick={() => void refresh(wallet)}
				>
					Retry now
				</button>
			</div>
		) : (
			<div className="note" role="status">
				{startupMessage}
			</div>
		));
	const delayed = online && typeof syncIssue === "string" && syncIssue && (
		<div
			role="status"
			className={page === "Galaxy" ? "sync-delay float toast" : "sync-delay"}
		>
			<Icon name="refresh" />
			<span>
				<strong>{syncIssue}</strong>
				Showing the last confirmed data. Retrying automatically.
			</span>
			<Control
				title="Dismiss sync notice"
				icon="close"
				onClick={() => setSyncIssue("")}
			/>
		</div>
	);
	const feedback =
		stage && online ? (
			<TransactionProgress
				walletName={walletName}
				key={stage.name}
				stage={stage.name}
				hash={stage.hash}
				confirmation={typeof msg === "string" ? msg : ""}
				since={stage.since}
				moving={moving}
				floating={page === "Galaxy"}
			/>
		) : (
			<FeedbackBanner
				floating={page === "Galaxy"}
				message={
					!online
						? offline
						: msg || (typeof syncIssue === "string" ? "" : syncIssue)
				}
				dismiss={online ? () => (msg ? say("") : setSyncIssue("")) : undefined}
			/>
		);
	const pending = !loadingTestnet && (
		<div className="note">
			{readOnly
				? "Mainnet preview · Explore the map and preview flights. Accounts, progress and transactions are disabled."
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
					aria-labelledby="brand-name"
					aria-describedby="brand-slogan"
					onClick={() => navigate("Galaxy")}
				>
					<img alt="" src="/mark.svg" />
					<span id="brand-name">Lumonautica</span>
					<small id="brand-slogan">Discover Stellar Together</small>
				</button>
				<nav>
					{pages.map((key) => (
						<button
							type="button"
							key={key}
							aria-current={activeTab === key ? "page" : undefined}
							aria-description={
								key === "Guild"
									? guildLabel
									: key === "Profile"
										? profileLabel
										: undefined
							}
							title={
								key === "Guild"
									? guildLabel
									: key === "Profile"
										? profileLabel
										: undefined
							}
							onClick={() => navigate(key)}
						>
							<Icon name={key} size={19} />
							{key}
							{key === "Profile" && profileLabel && (
								<span className="guild-badges" aria-hidden="true">
									<span className="application-badge">
										{mentorCount > 99 ? "99+" : mentorCount}
									</span>
								</span>
							)}
							{key === "Guild" && guildLabel && (
								<span className="guild-badges" aria-hidden="true">
									{leadershipOffer && (
										<span className="leadership-badge">
											<Icon name="crown" size={14} />
										</span>
									)}
									{applicationCount > 0 && (
										<span className="application-badge">
											{applicationCount > 99 ? "99+" : applicationCount}
										</span>
									)}
								</span>
							)}
						</button>
					))}
				</nav>
				<button
					type="button"
					className="network"
					data-network={mode}
					title="Switch network"
					aria-label={`Switch network, ${mode}`}
					aria-haspopup="dialog"
					disabled={busy || !!quote}
					onClick={() => navigate("Switch network")}
				>
					<i />
					{mode}
					<Icon name="chevron" size={14} />
				</button>
				{readOnly ? (
					<div className="readonly">
						<Icon name="lock" size={16} /> <span>Read only</span>
					</div>
				) : (
					<button
						type="button"
						className="primary connect"
						aria-label={wallet ? "Wallet details" : "Connect wallet"}
						onClick={() => navigate("Wallet")}
					>
						<Icon name="wallet" />
						<span>{wallet ? short(wallet) : "Connect wallet"}</span>
					</button>
				)}
			</header>
			{status && (
				<button
					type="button"
					className="float hud"
					onClick={() => navigate("Profile")}
				>
					<strong className="hud-name" title={status.player.name}>
						{status.player.name}
					</strong>
					<span>
						Lv. {status.level} ·{" "}
						{BigInt(status.player.xp) - threshold(status.level)}/
						{threshold(status.level + 1) - threshold(status.level)} XP
					</span>
					<span className="hud-location">
						<Icon name="energy" size={14} />
						{energy} · {atlas.planets[current].name}
						{status.player.guild > 0 && ` · Guild #${status.player.guild}`}
					</span>
				</button>
			)}
			<Galaxy
				preview={preview}
				endPreview={() => setPreview(null)}
				moving={moving}
				showFren={
					page === "Galaxy" &&
					online &&
					!busy &&
					!stage &&
					!quote &&
					!msg &&
					!syncIssue &&
					(!reward || reward.dismissed === true)
				}
				toggleMotion={reduced ? undefined : () => pause(!paused)}
				atlas={chart}
				progress={progress}
				startupMessage={startupMessage}
				status={status}
				selected={page === "Planet" ? planet : null}
				select={select}
				list={() => navigate("Planets")}
				help={() => navigate("How to play")}
				scope={readOnly ? "mainnet-preview" : (network?.contract ?? "local")}
			/>
			{page !== "Galaxy" && (
				<Sheet
					key={panel + planet}
					closeOnBackdrop={!creatingGuild}
					success={welcoming}
					title={
						visits.length ? "Profile" : panel === "Planet" ? p.name : panel
					}
					close={() => {
						if (page === "Connecting" && !wallet) cancelConnection("Galaxy");
						else show("Galaxy");
					}}
					back={
						visits.length
							? backToList
							: page === "Planet" && viaList
								? () => navigate("Planets")
								: undefined
					}
				>
					{startupNotice || delayed}
					<section>
						{welcoming && (
							<Welcome
								name={registeredName}
								status={status}
								genesis={atlas.planets[0]}
								quests={() => select(0)}
							/>
						)}
						{page === "Switch network" && (
							<NetworkPicker
								provider={provider}
								active={mode}
								mode={wallet ? "connected" : "visitor"}
								onSelect={switchNetwork}
							/>
						)}
						{page === "Switch to Testnet" && (
							<NetworkPicker
								provider={provider}
								active="Testnet"
								mode="connect"
								onCancel={() =>
									navigate(provider ? "Stellar Wallets Kit" : "Wallet")
								}
								onSelect={() => {
									navigate(provider ? "Stellar Wallets Kit" : "Wallet");
									say(
										provider
											? `${walletName} is on Testnet. Select ${walletName} to continue.`
											: "Varial is on Testnet. Select Connect Varial to continue.",
									);
								}}
							/>
						)}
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
									or XP. Network fees can apply.
								</p>
								<p>
									{!loadingTestnet && (
										<>
											Active quests offer{" "}
											{atlas.quests.reduce(
												(total, q) => total + (q.active ? q.xp : 0),
												0,
											)}{" "}
											XP in total.{" "}
										</>
									)}
									See all missions in the Genesis mission log. Land on each
									quest’s home planet to claim its XP.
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
						{page === "Stellar Wallets Kit" && !readOnly && !wallet && (
							<WalletKitPicker
								choose={startConnection}
								back={() => navigate("Wallet")}
								disabled={busy || !online}
							/>
						)}
						{panel === "Wallet" && !readOnly && (
							<>
								{!network && pending}
								<h3>
									{wallet
										? `${walletName} connected · Stellar Testnet`
										: "Connect on Stellar Testnet"}
								</h3>
								{!wallet && page === "Connecting" ? (
									<button
										type="button"
										onClick={() =>
											cancelConnection(
												provider ? "Stellar Wallets Kit" : "Wallet",
											)
										}
									>
										Cancel
									</button>
								) : !wallet ? (
									<>
										<p>
											Choose a separate test account in your wallet. In Varial,
											open <strong>Settings → Network → Testnet</strong>.
										</p>
										<p>
											Connecting only shares your public address and network. No
											XLM or signature is needed. Never share a secret key or
											recovery phrase.
										</p>
										<button
											type="button"
											disabled={busy || !online}
											className="primary"
											onClick={() => startConnection()}
										>
											<Icon name="wallet" />
											Connect Varial
										</button>
										<button
											type="button"
											disabled={busy || !online}
											onClick={() => navigate("Stellar Wallets Kit")}
										>
											<Icon name="wallet" />
											Stellar Wallets Kit <Icon name="chevron" />
										</button>
										<button
											type="button"
											disabled={busy}
											onClick={() => navigate("Switch network")}
										>
											Switch network <Icon name="chevron" />
										</button>
									</>
								) : page === "Connecting" ? (
									<p role="status">Checking your Lumonaut on Testnet…</p>
								) : (
									<>
										<p>{wallet}</p>
										{network && profile === null && !registeredName && (
											<p>
												Use a separate test account. Testnet resets can erase
												progress.
											</p>
										)}
										{network &&
											profile === null &&
											(registeredName ? (
												<p>
													{registeredName} is registered. Refresh from Testnet
													to load your profile.
												</p>
											) : (
												<RegistrationForm act={act} playable={playable} />
											))}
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
							chart.planets.map((world) => (
								<button
									key={world.id}
									type="button"
									className="line"
									style={theme(world.art)}
									onClick={() => select(world.id)}
								>
									<span className="thumbnail">
										<Globe art={world.art} diameter={38} moving={false} />
									</span>
									<span>
										{world.name}
										<small>
											{destinationInfo(world.id)} ·{" "}
											{shortest(chart.paths, current, world.id).length - 1} hops
										</small>
									</span>
									<Icon name="chevron" />
								</button>
							))}
						{page === "Planet" && (
							<PlanetSheet
								trade={trade}
								navigate={navigate}
								manualRefresh={manualRefresh}
								loadingTestnet={loadingTestnet}
								readOnly={readOnly}
								syncingClaim={syncingClaim}
								moving={moving}
								preview={() => {
									navigate("Galaxy");
									setPreview(p.id);
								}}
								{...{
									p,
									atlas,
									chart,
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
						{creatingGuild && atlas.settings && (
							<GuildForm
								config={atlas.settings}
								playable={playable && status?.player.guild === 0}
								act={act}
								cancel={() => navigate("Guild")}
							/>
						)}
						{(page === "Guild" ||
							page === "Leaderboard" ||
							page === "Profile") &&
							(readOnly ? (
								<>
									{pending}
									{start}
								</>
							) : (
								[null, ...visits].map((visit, depth) => (
									<Activity
										key={visit?.id ?? 0}
										mode={depth === visits.length ? "visible" : "hidden"}
									>
										<Community
											provider={provider}
											loadingTestnet={loadingTestnet}
											mentoring={mentoring}
											findMentor={() => navigate("Leaderboard")}
											page={visit ? "Profile" : page}
											viewUser={visit?.address ?? ""}
											createGuild={() => navigate("Create guild")}
											{...{
												viewProfile,
												atlas,
												status,
												wallet,
												network,
												ownRoster,
												act,
												playable,
												say,
												start,
											}}
										/>
									</Activity>
								))
							))}
						{network &&
							page !== "Stellar Wallets Kit" &&
							page !== "Connecting" &&
							page !== "Switch network" &&
							page !== "Switch to Testnet" &&
							(!welcoming || !status) && (
								<button
									type="button"
									disabled={busy}
									onClick={() => {
										say("");
										setManualRefresh((previous) => previous + 1);
										void refresh(wallet);
									}}
								>
									<Icon name="refresh" />
									Refresh from Testnet
								</button>
							)}
					</section>
					{feedback}
				</Sheet>
			)}
			{quote && (
				<Sheet
					title="Review transaction"
					closeOnBackdrop={quote.method !== "create_guild"}
					close={() => setQuote(null)}
				>
					<section>
						<small>Stellar Testnet · {quote.method}</small>
						<h3>{wallet}</h3>
						{quote.method === "exchange" ? (
							quote.details.map((detail) => <p key={detail}>{detail}</p>)
						) : (
							<>
								<p>Game contract · {network?.contract}</p>
								{quote.method.includes("mentor") && (
									<p className="mentorship-warning">{mentorshipWarning}</p>
								)}
								{quote.args.map((_, i) =>
									quote.method === "claim_soroban" && i === 2 ? null : (
										<p key={String(i)}>
											{quote.labels[i]} · {reviewValue(quote, i, atlas)}
										</p>
									),
								)}
							</>
						)}
						{quotedRule && (
							<p>
								{quotedRule.name} · Reward · {quotedRule.xp} XP ·{" "}
								{quotedRule.energy} energy
							</p>
						)}
						{quote.method === "travel" && Array.isArray(quote.args[0]) && (
							<p>Travel cost · {(quote.args[0].length - 1) * 5} energy</p>
						)}
						<p>
							Maximum network fee · {xlm(quote.fee)} test XLM
							<br />
							Includes {xlm(quote.inclusionFee)} test XLM for inclusion.
						</p>
						<QuoteApproval
							walletName={walletName}
							expires={Number(quote.tx.timeBounds?.maxTime)}
							confirm={confirm}
							renew={() => {
								setQuote(null);
								if (quote.method === "exchange") trade(quote.args[0]);
								else act(quote.method, ...quote.args);
							}}
						/>
					</section>
				</Sheet>
			)}
			{reward && !reward.dismissed && (
				<Sheet title="XP claimed" success close={dismissReward}>
					<section>
						<ClaimReward
							rule={reward.rule}
							before={reward.before}
							completedTotal={reward.completedTotal}
							status={syncingClaim ? null : status}
							dismiss={dismissReward}
							moving={moving}
						/>
					</section>
				</Sheet>
			)}
			{page === "Galaxy" && (stage || msg ? feedback : delayed || feedback)}
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
