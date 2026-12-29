import { useEffect, useId, useState, type ReactNode } from "react";
import {
	type Act,
	type Network,
	type Atlas,
	type Status,
	type Guild,
	MENTOR_QUEST,
	type Player,
	problem,
	type Feedback,
	roles,
	short,
	threshold,
	guildCapacity,
	notice,
} from "./game.ts";
import { Avatar, Icon } from "./Art.tsx";
import { ErrorAlert } from "./Feedback.tsx";
import { Mentorship, type useMentorship } from "./Mentorship.tsx";
import type { WalletProvider } from "./wallet.ts";

type Props = {
	provider?: WalletProvider;
	page: string;
	viewUser: string;
	viewProfile: (address: string, trigger: HTMLButtonElement) => void;
	createGuild: () => void;
	atlas: Atlas;
	status: Status | null;
	wallet: string;
	network: Network | null;
	loadingTestnet: boolean;
	ownRoster: ReturnType<typeof useRoster>;
	mentoring: ReturnType<typeof useMentorship>;
	findMentor: () => void;
	act: Act;
	playable: boolean;
	say: (message: Feedback) => void;
	start: ReactNode;
};
type Row = {
	id: string;
	name: string;
	score: string;
	level?: number | null;
	rank: string;
	count: number;
};
type Board = { rows: Row[]; own?: Row; ledger: number; stale: boolean };
type Membership = {
	wallet: string;
	name: string;
	role: number;
	level: number | null;
};
type Roster = {
	members: Membership[];
	requests: (Membership & { appliedAt: string | null })[];
	offer: string | null;
	stale: boolean;
};

// Only poll the connected player's own guild. The panel and menu share the response.
export function useRoster(
	network: Network | null,
	id: number,
	membership = "",
) {
	const scope = network && id ? `${network.contract}:${id}:${membership}` : "";
	const [result, setResult] = useState<{
		scope: string;
		data: Roster | null;
	}>();
	useEffect(() => {
		if (!network || !scope) {
			setResult(undefined);
			return;
		}
		const controller = new AbortController();
		let reading = false;
		async function read() {
			if (reading || (membership && document.hidden)) return;
			reading = true;
			try {
				if (!navigator.onLine) throw Error();
				const data: Roster = await request(
					`guild/${id}`,
					undefined,
					AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
				);
				if (!Array.isArray(data.members) || !Array.isArray(data.requests))
					throw Error();
				if (!controller.signal.aborted) setResult({ scope, data });
			} catch {
				if (!controller.signal.aborted)
					setResult((previous) => ({
						scope,
						data:
							membership && previous?.scope === scope && previous.data
								? { ...previous.data, stale: true }
								: null,
					}));
			} finally {
				reading = false;
			}
		}
		void read();
		const timer = membership ? setInterval(read, 20000) : undefined;
		if (membership) document.addEventListener("visibilitychange", read);
		window.addEventListener("online", read);
		return () => {
			controller.abort();
			clearInterval(timer);
			document.removeEventListener("visibilitychange", read);
			window.removeEventListener("online", read);
		};
	}, [network, scope, id, membership]);
	return { id, data: result?.scope === scope ? result.data : undefined };
}

const applicationTime = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

function PlayerLevel({ level }: { level?: number | null }) {
	return (
		<span className="member-level">
			{level == null ? "Level pending" : `Lv. ${level}`}
		</span>
	);
}

function MemberProfile({
	member,
	viewProfile,
	children,
}: {
	member: Membership;
	viewProfile: Props["viewProfile"];
	children: ReactNode;
}) {
	const { wallet, name, level } = member;
	return (
		<button
			className="member-profile"
			type="button"
			onClick={(event) => viewProfile(wallet, event.currentTarget)}
		>
			<Avatar seed={wallet} />
			<span>
				{name || short(wallet)}
				<span className="member-role">{children}</span>
			</span>
			<PlayerLevel level={level} />
		</button>
	);
}
const byName = new Intl.Collator("en", { sensitivity: "base" });

function sortedRoster(
	guild: Guild,
	members: Membership[],
	wallet: string,
	status: Status | null,
) {
	const indexed = new Map(members.map((member) => [member.wallet, member]));
	// Use the contract's membership list even when the index is a ledger behind.
	return guild.members
		.map((address) => {
			const member = indexed.get(address);
			const self =
				address === wallet && status?.player.guild === guild.id ? status : null;
			return {
				wallet: address,
				name: self?.player.name ?? member?.name ?? "",
				role: self?.role ?? member?.role ?? 0,
				level: self?.level ?? member?.level ?? null,
			};
		})
		.sort(
			(a, b) =>
				(b.level ?? 0) - (a.level ?? 0) ||
				byName.compare(a.name || a.wallet, b.name || b.wallet) ||
				a.wallet.localeCompare(b.wallet, "en"),
		);
}

function revealMemberActions(panel: HTMLFieldSetElement | null) {
	panel?.closest("li")?.scrollIntoView({ block: "nearest" });
}

function Roster({
	members,
	guildId,
	wallet,
	leader,
	mod,
	viewProfile,
	act,
	playable,
}: Pick<Props, "wallet" | "viewProfile" | "act" | "playable"> & {
	members: Membership[];
	guildId: number;
	leader: boolean;
	mod: boolean;
}) {
	const title = useId();
	const [expanded, setExpanded] = useState("");
	return (
		<>
			<h3 id={title}>Roster</h3>
			<ul className="roster" aria-labelledby={title}>
				{members.map((member) => {
					const { wallet: address, role } = member;
					const canManage =
						address !== wallet &&
						((mod && role === 1) || (leader && role === 2));
					const open = canManage && expanded === address;
					const label = `Actions for ${member.name || short(address)}`;
					return (
						<li key={address}>
							<div className="member-summary">
								<MemberProfile member={member} viewProfile={viewProfile}>
									{role ? roles[role] : "Role pending"}
								</MemberProfile>
								{canManage && (
									<button
										type="button"
										className="control member-toggle"
										title={label}
										aria-label={label}
										aria-expanded={open}
										aria-controls={open ? `${title}-actions` : undefined}
										onClick={() => setExpanded(open ? "" : address)}
									>
										<Icon name={open ? "chevron" : "more"} size={20} />
									</button>
								)}
							</div>
							{open && (
								<fieldset
									className="member-actions"
									disabled={!playable}
									aria-label={label}
									id={`${title}-actions`}
									ref={revealMemberActions}
								>
									{leader && (
										<>
											<button
												type="button"
												onClick={() =>
													act("change_role", guildId, address, role !== 2)
												}
											>
												{role === 2 ? "Demote" : "Promote"} moderator
											</button>
											<button
												type="button"
												onClick={() =>
													act("offer_leadership", guildId, address)
												}
											>
												Offer leadership
											</button>
										</>
									)}
									{role === 1 && (
										<button
											type="button"
											className="remove-member"
											onClick={() => act("remove", guildId, address)}
										>
											Remove member
										</button>
									)}
								</fieldset>
							)}
						</li>
					);
				})}
			</ul>
		</>
	);
}

type Timeline = { kind: string; at: string; data: (string | number)[] };
type Contact = { discord: string; telegram: string; share: boolean };
async function request(path: string, data?: object, signal?: AbortSignal) {
	const res = await fetch(`/api/${path}`, {
		signal,
		method: data ? "POST" : "GET",
		cache: "no-store",
		headers: {
			"X-Game": "1",
			...(data ? { "Content-Type": "application/json" } : {}),
		},
		body: data ? JSON.stringify(data) : undefined,
	});
	if (res.status === 403 && path === "contacts/read")
		notice(
			"This player may have no shared usernames, or your access may have changed.",
			"Guild contacts unavailable",
		);
	if (res.status === 403 && path === "contacts/save")
		notice(
			"Refresh your profile and confirm your wallet and current guild before trying again.",
			"Contacts weren’t saved",
		);
	if (!res.ok)
		notice(
			res.status === 403
				? "Sign in again. Contacts require current guild membership."
				: "Service unavailable. Try again later.",
		);
	return res.json();
}
const unverified = (
	<div className="contact-warning">
		<Icon name="warning" size={17} />
		<div>
			<strong>Unverified usernames</strong>
			<p>
				Players enter these names themselves. Lumonautica can’t confirm they’re
				accurate or belong to the player.
			</p>
		</div>
	</div>
);

function Contacts({
	provider,
	a,
	viewer,
	say,
	guild,
	generation,
}: {
	provider?: WalletProvider;
	a: string;
	viewer: string;
	say: Props["say"];
	guild: number;
	generation: number;
}) {
	const owner = a === viewer;
	const [contact, load] = useState<Contact | null>(null);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		if (!contact) return;
		const clear = () => load(null);
		document.addEventListener("visibilitychange", clear);
		const timer = setTimeout(clear, owner ? 240000 : 30000);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", clear);
		};
	}, [contact, owner]);
	const read = async () => {
		setBusy(true);
		try {
			await (await import("./wallet.ts")).authenticate(
				viewer,
				request,
				provider,
			);
			const details = await request("contacts/read", { wallet: a });
			if (!document.hidden) load(details);
		} catch (e) {
			say(problem(e, "Couldn’t load contact details"));
		} finally {
			setBusy(false);
		}
	};
	if (!contact)
		return (
			<>
				<p>
					{owner
						? "Share optional Telegram and Discord usernames with your current guild."
						: "Only current guild members can view shared usernames."}{" "}
					Confirm your wallet in {provider?.name ?? "Varial"} to continue.
				</p>
				<button type="button" disabled={busy} onClick={read}>
					{busy
						? "Verifying wallet…"
						: owner
							? "Manage guild contacts"
							: "View guild contacts"}
				</button>
			</>
		);
	if (!owner)
		return (
			<>
				{unverified}
				{contact.telegram && (
					<div className="contact-handle">
						<span>Telegram</span>
						<strong>{contact.telegram}</strong>
					</div>
				)}
				{contact.discord && (
					<div className="contact-handle">
						<span>Discord</span>
						<strong>{contact.discord}</strong>
					</div>
				)}
				<button type="button" onClick={() => load(null)}>
					Hide contacts
				</button>
			</>
		);
	const save = async (telegram: string, discord: string, share: boolean) => {
		setBusy(true);
		try {
			await request("contacts/save", {
				wallet: viewer,
				guild,
				generation,
				telegram,
				discord,
				share,
			});
			load(null);
			say(
				!telegram && !discord
					? "Guild contacts deleted."
					: share
						? `Contacts shared with guild #${guild}.`
						: "Sharing stopped. Only you can see your saved usernames.",
			);
		} catch (e) {
			say(problem(e, "Couldn’t save contact details"));
		} finally {
			setBusy(false);
		}
	};
	return (
		<form
			autoComplete="off"
			onSubmit={(e) => {
				e.preventDefault();
				const form = new FormData(e.currentTarget);
				const handle = (key: string) => String(form.get(key) ?? "").trim();
				const telegram = handle("telegram"),
					discord = handle("discord");
				if (!telegram && !discord) {
					say({
						title: "Enter a username",
						detail: "Add your Telegram or Discord username before sharing.",
					});
					return;
				}
				if (
					![telegram, discord].every((value) =>
						/^[@a-zA-Z0-9._-]{0,40}$/.test(value),
					)
				) {
					say({
						title: "Check your usernames",
						detail:
							"Enter a username without a link or spaces. Use letters A–Z, numbers, @, periods, underscores or hyphens.",
					});
					return;
				}
				void save(telegram, discord, true);
			}}
		>
			{unverified}
			{(["telegram", "discord"] as const).map((field) => (
				<label key={field}>
					{field === "telegram" ? "Telegram" : "Discord"} username
					<input
						name={field}
						maxLength={40}
						autoCapitalize="none"
						spellCheck={false}
						defaultValue={contact[field]}
						disabled={busy || !guild}
						placeholder="Optional"
					/>
				</label>
			))}
			<p>
				{guild
					? `Only members of guild #${guild} can see the usernames you share. Sharing stops when you leave, but members may keep a copy.`
					: "Join a guild to share your usernames."}
			</p>
			{guild > 0 && (
				<button className="primary" type="submit" disabled={busy}>
					{contact.share ? "Update contacts for guild #" : "Share with guild #"}
					{guild}
				</button>
			)}
			{contact.share && (
				<button
					type="button"
					disabled={busy}
					onClick={() => void save(contact.telegram, contact.discord, false)}
				>
					Stop sharing
				</button>
			)}
			{(contact.telegram || contact.discord) && (
				<button
					type="button"
					disabled={busy}
					onClick={() => void save("", "", false)}
				>
					Delete contacts
				</button>
			)}
			<button type="button" disabled={busy} onClick={() => load(null)}>
				Cancel
			</button>
		</form>
	);
}
export function Community({
	provider,
	page,
	viewUser,
	viewProfile,
	createGuild,
	atlas,
	status,
	wallet,
	network,
	loadingTestnet,
	ownRoster,
	mentoring,
	findMentor,
	act,
	playable,
	say,
	start,
}: Props) {
	const [snapshot, setSnapshot] = useState<{
		guild: Guild;
		indexedOffer: string | null;
	} | null>(null);
	const [player, setPlayer] = useState<Status | null>(
			viewUser && viewUser !== wallet ? null : status,
		),
		[history, setHistory] = useState<Timeline[] | null>(null);
	const [board, load] = useState<Board | null>(null),
		[group, setGroup] = useState(page === "Guild" ? "guilds" : "players");
	const [query, search] = useState(""),
		[offset, paginate] = useState(0),
		[chosen, choose] = useState(
			page === "Guild" ? (status?.player.guild ?? 0) : 0,
		);
	const [failure, failed] = useState(false);
	const a = viewUser || wallet,
		own = a === wallet;
	const mine = !!status && chosen === ownRoster.id && !!chosen;
	const selectedRoster = useRoster(network, mine ? 0 : chosen);
	const detail = (mine ? ownRoster : selectedRoster).data;
	// Recheck the contract if the indexed offer changes while the panel is open.
	const indexedOffer = mine ? (detail?.offer ?? null) : null;
	useEffect(() => {
		if (!network) return;
		let active = true;
		failed(false);
		const run = async () => {
			if (page === "Profile" && !chosen) {
				if (!a) return;
				const sdk = await import("./wallet.ts");
				// Start the public history read now, but let the profile appear independently.
				const timeline = request(`history/${a}`).catch(() => null);
				const p = own ? status : await sdk.read<Status>(network, "status", a);
				if (active) setPlayer(p);
				const result = await timeline;
				if (active) {
					if (result) setHistory(result);
					else failed(true);
				}
			} else if (chosen) {
				const sdk = await import("./wallet.ts");
				const guild = await sdk.read<Guild>(network, "guild", chosen);
				if (active) setSnapshot({ guild, indexedOffer });
			} else {
				const data = await request(
					`rank/${group}?${new URLSearchParams({ offset: String(offset), q: query, own: group === "players" ? wallet : String(status?.player.guild ?? 0) })}`,
				);
				if (active) load(data);
			}
		};
		void run().catch(() => {
			if (active) failed(true);
		});
		return () => {
			active = false;
		};
	}, [
		page,
		network,
		chosen,
		query,
		offset,
		group,
		wallet,
		a,
		own,
		status,
		indexedOffer,
	]);
	function browse() {
		choose(0);
		setSnapshot(null);
		load(null);
	}
	const wait =
		failure || (chosen && detail === null) ? (
			<ErrorAlert
				problem={{
					title: "Live records unavailable",
					detail: "Select Refresh from Testnet to try again.",
				}}
			/>
		) : (
			<p>Reading Testnet…</p>
		);
	const offline = !loadingTestnet && (
		<div className="note">
			Testnet preview ·{" "}
			{page === "Guild"
				? "Guilds open after deployment."
				: page === "Profile"
					? wallet
						? "Lumonaut registration opens when the game contract is live on Testnet. You can preview flights and explore the mission log now."
						: "Connect a wallet to identify your Lumonaut. Registration opens after deployment."
					: "Standings will appear after deployment and indexing."}
		</div>
	);
	if (page === "Profile" && !chosen) {
		if (own && wallet && !player)
			return (
				<>
					<div className="row">
						<Avatar seed={wallet} />
						<div>
							<small>{provider?.name ?? "Varial"} connected · Testnet</small>
							<h3>{short(wallet)}</h3>
						</div>
					</div>
					{!network && offline}
					{start}
				</>
			);
		if (!network || !player || !a)
			return (
				<>
					{!network && offline}
					{own ? start : wait}
				</>
			);
		const p: Player = player.player;
		return (
			<>
				<div className="row">
					<Avatar seed={a} />
					<h3>{p.name}</h3>
				</div>
				<p>{a}</p>
				<div className="box">
					<h3>
						Level {player.level} · {p.xp} XP
					</h3>
					<p>
						{BigInt(p.xp) - threshold(player.level)} /{" "}
						{threshold(player.level + 1) - threshold(player.level)} XP to level{" "}
						{player.level + 1}
					</p>
					<p>
						{p.energy} / 100 energy ·{" "}
						{atlas.planets[player.location.planet].name}
					</p>
					<p>
						{roles[player.role]} {p.guild > 0 && `· Guild #${p.guild}`}
					</p>
				</div>
				{wallet &&
					status &&
					(own ||
						(network.contacts &&
							p.guild !== 0 &&
							p.guild === status.player.guild)) && (
						<div className="box guild-contacts">
							<h3>
								<Icon name="lock" size={16} />
								Guild contacts
							</h3>
							{network.contacts ? (
								<Contacts
									provider={provider}
									key={[
										wallet,
										a,
										p.guild,
										p.generation,
										status.player.generation,
									].join(":")}
									a={a}
									viewer={wallet}
									guild={p.guild}
									generation={p.generation}
									say={say}
								/>
							) : (
								<p>
									Telegram and Discord sharing is unavailable on this server.
								</p>
							)}
						</div>
					)}
				{atlas.quests.some((q) => q.id === MENTOR_QUEST) && (
					<Mentorship
						key={a}
						{...{ network, wallet, viewProfile, act, playable }}
						subject={a}
						name={p.name}
						mine={mentoring}
						find={findMentor}
					/>
				)}
				<h3>Visited planets</h3>
				<p>
					{atlas.planets
						.filter((world) => (1 << world.id) & player.location.visited)
						.map((world) => world.name)
						.join(" · ")}
				</p>
				<h3>Achievements · {player.claimed.length}</h3>
				{player.claimed.length === 0 && (
					<p>No claims yet. Explore a new planet to earn G02.</p>
				)}
				{player.claimed.map(({ rule: q, at }) => (
					<div key={q.id} className="box">
						{q.name} · +{q.xp} XP
						<p>
							{q.description} ·{" "}
							{new Date(Number(at) * 1000).toLocaleDateString()}
						</p>
					</div>
				))}
				<h3>Guild history</h3>
				{history?.map((h, i) => (
					<button
						type="button"
						className="line"
						key={i.toString()}
						onClick={() => choose(Number(h.data[1]))}
					>
						{new Date(h.at).toLocaleDateString()} ·{" "}
						{h.kind === "role" ? roles[Number(h.data[3])] : h.kind} ·{" "}
						{h.data[2]} #{h.data[1]}
					</button>
				))}
				{failure ? (
					<ErrorAlert
						problem={{
							title: "History incomplete",
							detail: "Refresh from Testnet to reload recent activity.",
						}}
					/>
				) : (
					<p>
						{history
							? "Only indexed events are shown."
							: "Reading guild history…"}
					</p>
				)}
			</>
		);
	}
	if (page === "Guild" && !network)
		return (
			<>
				{offline}
				<h3>Explore together</h3>
				<p>
					Join at level 2 for free or found a guild from level 1 for 50 test
					XLM. Network fees are separate. Guilds can have up to {guildCapacity}{" "}
					members. Each Lumonaut adds their full level to the guild.
				</p>
				{!wallet && start}
			</>
		);
	if (chosen) {
		if (!snapshot || snapshot.guild.id !== chosen || !detail)
			return (
				<>
					{wait}
					<button type="button" onClick={browse}>
						Back to guilds
					</button>
				</>
			);
		const { members, requests: applications } = detail;
		const g = snapshot.guild,
			offer = snapshot.indexedOffer === indexedOffer ? g.offer : undefined,
			leader = mine && status.role === 3,
			mod = mine && (status.role === 2 || leader),
			applied = applications.some((r) => r.wallet === wallet);
		const roster = sortedRoster(g, members, wallet, status);
		return (
			<>
				<button type="button" onClick={browse}>
					{page === "Profile" ? "Back to profile" : "All guilds"}
				</button>
				<div className="row">
					<Avatar seed={`guild${chosen}`} />
					<h3>
						{g.name} #{chosen}
					</h3>
				</div>
				<p>
					Level {g.score} · {g.members.length}/{guildCapacity} members ·{" "}
					{g.archived
						? "Archived"
						: g.open
							? "Open enrollment"
							: "By application"}{" "}
					· {new Date(Number(g.created) * 1000).toLocaleDateString()}
				</p>
				<p>{g.description}</p>
				{!g.archived && (
					<>
						{!status
							? start
							: !status.player.guild &&
								(status.level < 2 ? (
									<p>Level 2 required to join.</p>
								) : applied ? (
									<button
										type="button"
										onClick={() => act("withdraw_request", chosen)}
									>
										Withdraw application
									</button>
								) : (
									<button
										className="primary"
										type="button"
										disabled={!playable || g.members.length >= guildCapacity}
										onClick={() => act(g.open ? "join" : "apply", chosen)}
									>
										{g.members.length >= guildCapacity
											? "Guild full"
											: g.open
												? "Join guild · Free"
												: "Apply to join"}
									</button>
								))}
						{mine && !leader && offer === wallet && (
							<div className="box leadership-offer">
								<h3>
									<Icon name="crown" size={20} /> Leadership offer
								</h3>
								<p>
									You’ve been offered leadership of {g.name}. If you accept, the
									current leader becomes a member.
								</p>
								<button
									type="button"
									disabled={!playable}
									onClick={() => act("accept_leadership", chosen)}
								>
									Accept leadership
								</button>
							</div>
						)}
						{mod && detail.stale && (
							<p role="status">
								Application updates delayed. Showing the last indexed records.
							</p>
						)}
						{mod && applications.length > 0 && (
							<>
								<h3>Applications · {applications.length}</h3>
								{g.open ? (
									<p>Switch to applications to approve pending requests.</p>
								) : g.members.length >= guildCapacity ? (
									<p>
										The guild is full. A place must open before you can approve
										a request.
									</p>
								) : null}
								<ul className="roster" aria-label="Pending applications">
									{applications.map((m) => (
										<li key={m.wallet}>
											<MemberProfile member={m} viewProfile={viewProfile}>
												{m.appliedAt &&
												Number.isFinite(Date.parse(m.appliedAt)) ? (
													<time dateTime={m.appliedAt}>
														Applied{" "}
														{applicationTime.format(new Date(m.appliedAt))}
													</time>
												) : (
													"Application time unavailable"
												)}
											</MemberProfile>
											<div className="row application-actions">
												<button
													type="button"
													aria-label={`Approve ${m.name || short(m.wallet)}`}
													disabled={
														!playable ||
														g.open ||
														g.members.length >= guildCapacity
													}
													onClick={() => act("approve", chosen, m.wallet)}
												>
													<Icon name="check" size={16} /> Approve
												</button>
												<button
													type="button"
													aria-label={`Reject ${m.name || short(m.wallet)}`}
													disabled={!playable}
													onClick={() => act("reject", chosen, m.wallet)}
												>
													<Icon name="close" size={16} /> Reject
												</button>
											</div>
										</li>
									))}
								</ul>
							</>
						)}
						{leader && (
							<>
								<button
									type="button"
									onClick={() =>
										act("recruitment", chosen, !g.open, g.description)
									}
								>
									Switch to {g.open ? "applications" : "open enrollment"}
								</button>
								{offer && (
									<button
										type="button"
										onClick={() => act("offer_leadership", chosen, null)}
									>
										Cancel transfer offer
									</button>
								)}
							</>
						)}
						<Roster
							key={`${chosen}:${wallet}:${status?.role}`}
							members={roster}
							guildId={chosen}
							{...{ wallet, leader, mod, viewProfile, act, playable }}
						/>
						{mine &&
							(leader && g.members.length > 1 ? (
								<p>Transfer leadership before leaving.</p>
							) : (
								<button type="button" onClick={() => act("leave", chosen)}>
									{leader ? "Leave and archive" : "Leave guild"}
								</button>
							))}
					</>
				)}
			</>
		);
	}
	return (
		<>
			{page === "Leaderboard" ? (
				<div className="row">
					{["players", "guilds"].map((key) => (
						<button
							type="button"
							key={key}
							aria-pressed={group === key}
							onClick={() => {
								if (group !== key) load(null);
								setGroup(key);
								paginate(0);
							}}
						>
							{group === key && <Icon name="check" />}
							{key === "players" ? "Lumonauts" : "Guilds"}
						</button>
					))}
				</div>
			) : (
				<>
					{status?.player.guild ? (
						<button type="button" onClick={() => choose(status.player.guild)}>
							My guild
						</button>
					) : status ? (
						<button
							className="primary"
							type="button"
							disabled={!atlas.settings || !playable}
							onClick={createGuild}
						>
							Create guild
						</button>
					) : (
						start
					)}
					<input
						aria-label="Search active guilds"
						maxLength={30}
						value={query}
						placeholder="Search active guilds"
						onChange={(e) => {
							search(e.target.value);
							paginate(0);
						}}
					/>
				</>
			)}
			{!network ? (
				offline
			) : failure || !board ? (
				wait
			) : (
				<>
					<p>
						Testnet · Ledger {board.ledger} {board.stale && "· Index delayed"}
					</p>
					{board.own && <h3>Your rank · #{board.own.rank}</h3>}
					{!board.rows.length && <p>No entries yet.</p>}
					{board.rows.slice(0, 20).map((r) => (
						<button
							type="button"
							className="line"
							key={r.id}
							onClick={(event) =>
								group === "players"
									? viewProfile(r.id, event.currentTarget)
									: choose(Number(r.id))
							}
						>
							<span className="rank-number">#{r.rank}</span>
							<span>
								{r.name}
								<small>
									{r.score}{" "}
									{group === "players" ? "XP" : `level · ${r.count} members`}
								</small>
							</span>
							{group === "players" && <PlayerLevel level={r.level} />}
							<Icon name="chevron" />
						</button>
					))}
					<div className="row">
						<button
							type="button"
							disabled={!offset}
							onClick={() => paginate(offset - 20)}
						>
							Previous
						</button>
						<button
							type="button"
							disabled={board.rows.length <= 20}
							onClick={() => paginate(offset + 20)}
						>
							Next
						</button>
					</div>
				</>
			)}
		</>
	);
}
