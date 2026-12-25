import { useEffect, useId, useState, type ReactNode } from "react";
import {
	type Act,
	type Network,
	type Atlas,
	type Status,
	type Guild,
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
type Props = {
	page: string;
	viewUser: string;
	viewProfile: (address: string, trigger: HTMLButtonElement) => void;
	createGuild: () => void;
	atlas: Atlas;
	status: Status | null;
	wallet: string;
	network: Network | null;
	act: Act;
	playable: boolean;
	say: (message: Feedback) => void;
	start: ReactNode;
};
type Row = {
	id: string;
	name: string;
	score: string;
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
type Timeline = { kind: string; at: string; data: (string | number)[] };
type Contact = { discord: string; telegram: string; share: boolean };
async function request(path: string, data?: object) {
	const res = await fetch(`/api/${path}`, {
		method: data ? "POST" : "GET",
		cache: "no-store",
		headers: {
			"X-Game": "1",
			...(data ? { "Content-Type": "application/json" } : {}),
		},
		body: data ? JSON.stringify(data) : undefined,
	});
	if (!res.ok)
		notice(
			res.status === 403
				? "Sign in again. Contacts require current guild membership."
				: "Service unavailable. Try again later.",
		);
	return res.json();
}
function Contacts({
	a,
	owner,
	viewer,
	say,
}: {
	a: string;
	owner: boolean;
	viewer: string;
	say: Props["say"];
}) {
	const [contact, load] = useState<Contact | null>(null);
	useEffect(() => {
		if (!contact) return;
		const clear = () => load(null);
		document.addEventListener("visibilitychange", clear);
		const timer = setTimeout(clear, 30000);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", clear);
		};
	}, [contact]);
	const read = async () => {
		try {
			await (await import("./wallet.ts")).authenticate(viewer, request);
			load(await request("contacts/read", { wallet: a }));
		} catch (e) {
			say(problem(e, "Couldn’t load contact details"));
		}
	};
	if (!contact)
		return (
			<button type="button" onClick={read}>
				Sign in to {owner ? "manage" : "view"} guild contacts
			</button>
		);
	if (!owner)
		return (
			<div className="box">
				Telegram · {contact.telegram || "—"}
				<br />
				Discord · {contact.discord || "—"}
			</div>
		);
	return (
		<form
			className="box"
			onSubmit={async (e) => {
				e.preventDefault();
				const form = new FormData(e.currentTarget);
				try {
					await request("contacts/save", {
						telegram: form.get("telegram"),
						discord: form.get("discord"),
						share: form.has("share"),
					});
					load(null);
					say("Contact settings saved.");
				} catch (e) {
					say(problem(e, "Couldn’t save contact details"));
				}
			}}
		>
			<label>
				Telegram
				<input name="telegram" maxLength={40} defaultValue={contact.telegram} />
			</label>
			<label>
				Discord
				<input name="discord" maxLength={40} defaultValue={contact.discord} />
			</label>
			<p>
				Guild members could retain these handles after you leave. Sharing ends
				when your membership changes. Clear both fields to delete.
			</p>
			<label>
				<input
					style={{ width: 22, minHeight: 20, verticalAlign: "middle" }}
					type="checkbox"
					name="share"
					defaultChecked={contact.share}
				/>{" "}
				Share with my current guild
			</label>
			<button type="submit">Save contacts</button>
		</form>
	);
}
export function Community({
	page,
	viewUser,
	viewProfile,
	createGuild,
	atlas,
	status,
	wallet,
	network,
	act,
	playable,
	say,
	start,
}: Props) {
	const rosterTitle = useId();
	const [guild, setGuild] = useState<Guild | null>(null),
		[members, setMembers] = useState<Membership[]>([]),
		[applications, requests] = useState<Membership[]>([]);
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
	const mine = !!status && chosen === status.player.guild && !!chosen;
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
				const [g, detail] = await Promise.all([
					sdk.read<Guild>(network, "guild", chosen),
					request(`guild/${chosen}`),
				]);
				if (active) {
					setGuild(g);
					setMembers(detail.members);
					requests(detail.requests);
				}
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
	}, [page, network, chosen, query, offset, group, wallet, a, own, status]);
	function browse() {
		choose(0);
		setGuild(null);
		load(null);
	}
	const wait = failure ? (
		<ErrorAlert
			problem={{
				title: "Live records unavailable",
				detail: "Select Refresh from Testnet to try again.",
			}}
		/>
	) : (
		<p>Reading Testnet…</p>
	);
	const offline = (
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
							<small>Varial connected · Testnet</small>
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
				{network.contacts &&
					wallet &&
					status &&
					(own || (p.guild !== 0 && p.guild === status.player.guild)) && (
						<Contacts
							key={status.player.generation}
							a={a}
							owner={own}
							viewer={wallet}
							say={say}
						/>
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
		if (!guild || guild.id !== chosen)
			return (
				<>
					{wait}
					<button type="button" onClick={browse}>
						Back to guilds
					</button>
				</>
			);
		const g = guild,
			leader = mine && status.role === 3,
			mod = mine && status.role >= 2,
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
						{mod &&
							applications.map((m) => (
								<div className="box" key={m.wallet}>
									<button
										type="button"
										onClick={(event) =>
											viewProfile(m.wallet, event.currentTarget)
										}
									>
										<Avatar seed={m.wallet} />
										{m.name || short(m.wallet)} · Applicant
									</button>
									<div className="row">
										<button
											type="button"
											onClick={() => act("approve", chosen, m.wallet)}
										>
											Approve
										</button>
										<button
											type="button"
											onClick={() => act("reject", chosen, m.wallet)}
										>
											Reject
										</button>
									</div>
								</div>
							))}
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
								{g.offer && (
									<button
										type="button"
										onClick={() => act("offer_leadership", chosen, null)}
									>
										Cancel transfer offer
									</button>
								)}
							</>
						)}
						{g.offer === wallet && (
							<button
								type="button"
								onClick={() => act("accept_leadership", chosen)}
							>
								Accept leadership
							</button>
						)}
						<h3 id={rosterTitle}>Roster</h3>
						<ul className="roster" aria-labelledby={rosterTitle}>
							{roster.map(({ wallet: address, name, role, level }) => (
								<li key={address}>
									<button
										className="member-profile"
										type="button"
										onClick={(event) =>
											viewProfile(address, event.currentTarget)
										}
									>
										<Avatar seed={address} />
										<span>
											{name || short(address)}
											<span className="member-role">
												{role ? roles[role] : "Role pending"}
											</span>
										</span>
										<span className="member-level">
											{level === null ? "Level pending" : `Lv. ${level}`}
										</span>
									</button>
									{leader && address !== wallet && role > 0 && (
										<>
											<button
												type="button"
												onClick={() =>
													act("change_role", chosen, address, role !== 2)
												}
											>
												{role === 2 ? "Demote" : "Promote"} moderator
											</button>
											<button
												type="button"
												onClick={() => act("offer_leadership", chosen, address)}
											>
												Offer leadership
											</button>
										</>
									)}
									{mod && address !== wallet && role === 1 && (
										<button
											type="button"
											onClick={() => act("remove", chosen, address)}
										>
											Remove member
										</button>
									)}
								</li>
							))}
						</ul>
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
							#{r.rank}{" "}
							<span>
								{r.name}
								<small>
									{r.score}{" "}
									{group === "players" ? "XP" : `level · ${r.count} members`}
								</small>
							</span>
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
