import { useEffect, useState } from "react";
import { Avatar, Icon } from "./Art.tsx";
import type { Act, Network } from "./game.ts";

type Link = {
	wallet: string;
	name: string;
	level: number;
	active: boolean;
	request: number;
	at: string;
};
type Connections = {
	pending: number;
	total: number;
	outgoing: Link[];
	inbox: Link[];
	learners: Link[];
	stale: boolean;
};
export const mentorshipWarning =
	"Mentorship activity is public on Testnet. Requests and decisions stay on the ledger even if declined, cancelled or ended.";

// The menu and own profile share a single lookup. Never carry counts or
// actions across a wallet, deployment or pagination change.
export function useMentorship(
	network: Network | null,
	wallet: string,
	inbox = 0,
	page = 0,
) {
	const scope =
		network && wallet
			? [network.contract, network.hash, wallet, inbox, page].join(":")
			: "";
	const [result, setResult] = useState<{
		scope: string;
		data: Connections | null;
	}>();
	useEffect(() => {
		if (!network || !scope) {
			setResult(undefined);
			return;
		}
		const controller = new AbortController();
		let reading = false;
		const read = async () => {
			if (reading || document.hidden) return;
			reading = true;
			try {
				const res = await fetch(
					`/api/mentorship/${wallet}?inbox=${inbox}&page=${page}`,
					{
						cache: "no-store",
						signal: AbortSignal.any([
							controller.signal,
							AbortSignal.timeout(8000),
						]),
					},
				);
				if (!res.ok) throw Error();
				const data: Connections = await res.json();
				if (
					![data.inbox, data.learners, data.outgoing].every(Array.isArray) ||
					!Number.isSafeInteger(data.pending)
				)
					throw Error();
				if (!controller.signal.aborted) setResult({ scope, data });
			} catch {
				if (!controller.signal.aborted) setResult({ scope, data: null });
			} finally {
				reading = false;
			}
		};
		void read();
		const timer = setInterval(read, 20000);
		document.addEventListener("visibilitychange", read);
		window.addEventListener("online", read);
		return () => {
			controller.abort();
			clearInterval(timer);
			document.removeEventListener("visibilitychange", read);
			window.removeEventListener("online", read);
		};
	}, [scope, network, wallet, inbox, page]);
	return result?.scope === scope ? result.data : undefined;
}

type Props = {
	network: Network;
	wallet: string;
	subject: string;
	name: string;
	mine: ReturnType<typeof useMentorship>;
	viewProfile: (address: string, trigger: HTMLButtonElement) => void;
	act: Act;
	playable: boolean;
	find: () => void;
};
export function Mentorship({
	network,
	wallet,
	subject,
	name,
	mine,
	viewProfile,
	act,
	playable,
	find,
}: Props) {
	const own = wallet === subject;
	const [inbox, setInbox] = useState(0);
	const [page, setPage] = useState(0);
	const shared = own && !inbox && !page;
	const other = useMentorship(shared ? null : network, subject, inbox, page);
	const data = shared ? mine : other;
	useEffect(() => {
		if (!data) return;
		if (inbox && !data.inbox.length) setInbox(0);
		if (page && !data.learners.length) setPage(0);
	}, [data, inbox, page]);
	if (!data)
		return (
			<p className="meta">
				{data === null
					? "Mentorship unavailable. Refresh from Testnet."
					: "Reading mentorship…"}
			</p>
		);
	const mentors = data.outgoing.filter((x) => x.active);
	const sent = data.outgoing.filter((x) => !x.active);
	const link = mine?.outgoing.find((x) => x.wallet === subject);
	const reverse = data.outgoing.find((x) => x.wallet === wallet);
	const enabled = playable && data.stale === false && mine?.stale === false;
	const full = mine && mine.outgoing.length >= 3;
	const person = (x: Link) => (
		<button
			type="button"
			className="mentor-person"
			title={x.name}
			onClick={(e) => viewProfile(x.wallet, e.currentTarget)}
		>
			<Avatar seed={x.wallet} />
			<span>{x.name}</span>
			<small>Lv. {x.level}</small>
		</button>
	);
	const branch = (peers: Link[], above: boolean) => (
		<div className={above ? "mentor-branch mentors" : "mentor-branch learners"}>
			{peers.map((x) => (
				<div key={x.wallet}>
					{person(x)}
					{own && (
						<button
							type="button"
							className="mentor-end"
							disabled={!enabled}
							aria-label={`End mentorship with ${x.name}`}
							onClick={() =>
								act(
									"end_mentorship",
									above ? wallet : x.wallet,
									above ? x.wallet : wallet,
									x.request,
								)
							}
						>
							End link
						</button>
					)}
				</div>
			))}
		</div>
	);
	function pages(
		index: number,
		count: number,
		size: number,
		set: (n: number) => void,
		label: string,
	) {
		if (count <= size && !index) return null;
		return (
			<div className="row">
				<button
					type="button"
					disabled={!index}
					aria-label={`Previous ${label}`}
					onClick={() => set(index - 1)}
				>
					Previous
				</button>
				<span>
					{index + 1}/{Math.ceil(count / size)}
				</span>
				<button
					type="button"
					disabled={(index + 1) * size >= count}
					aria-label={`Next ${label}`}
					onClick={() => set(index + 1)}
				>
					Next
				</button>
			</div>
		);
	}
	return (
		<div className="mentorship">
			<h3>Mentorship</h3>
			{data.stale && (
				<p role="status">Mentorship updates delayed. Refresh from Testnet.</p>
			)}
			{own && data.pending > 0 && (
				<>
					<strong>Mentorship requests · {data.pending}</strong>
					{data.inbox.map((x) => (
						<div key={x.wallet} className="box">
							{person(x)}
							<div className="meta">
								Requested {new Date(x.at).toLocaleDateString()}
							</div>
							<div className="row">
								<button
									type="button"
									className="primary"
									disabled={!enabled}
									onClick={() =>
										act("answer_mentor", x.wallet, x.request, true)
									}
								>
									Accept
								</button>
								<button
									type="button"
									disabled={!enabled}
									onClick={() =>
										act("answer_mentor", x.wallet, x.request, false)
									}
								>
									Decline
								</button>
							</div>
						</div>
					))}
					{pages(inbox, data.pending, 5, setInbox, "requests")}
				</>
			)}
			{!own && mine && (
				<div className="box">
					{link ? (
						<p>
							{link.active
								? "This Lumonaut is your mentor."
								: "Your request is pending."}
						</p>
					) : reverse ? (
						<p>
							{reverse.active
								? "You mentor this Lumonaut."
								: "This Lumonaut has requested your mentorship. Respond in your profile."}
						</p>
					) : full ? (
						<p>
							All three slots are in use. Manage your links and pending requests
							in Profile.
						</p>
					) : (
						<>
							<p className="mentorship-warning">{mentorshipWarning}</p>
							<button
								type="button"
								className="primary"
								disabled={!enabled}
								onClick={() => act("request_mentor", subject)}
							>
								Request mentorship
							</button>
						</>
					)}
				</div>
			)}
			<section
				className="mentor-map"
				aria-label={`Mentorship graph for ${name}`}
			>
				<small>Mentors · {mentors.length} / 3</small>
				{mentors.length > 0 && branch(mentors, true)}
				<div className="mentor-center">
					<Avatar seed={subject} />
					<strong>{name}</strong>
				</div>
				{data.learners.length > 0 && branch(data.learners, false)}
				<small>Mentees · {data.total}</small>
				{pages(page, data.total, 3, setPage, "mentees")}
			</section>
			{own && (
				<>
					{sent.length > 0 && <strong>Sent requests · {sent.length}</strong>}
					{sent.map((x) => (
						<div key={x.wallet} className="row">
							{person(x)}
							<button
								type="button"
								disabled={!enabled}
								onClick={() => act("cancel_mentor", x.wallet, x.request)}
							>
								Cancel request
							</button>
						</div>
					))}
					<p className="meta">
						Choose up to three mentors from any guild or no guild. Pending
						requests reserve a slot. Either player can end a link.
					</p>
					{!full && (
						<button type="button" onClick={find}>
							Find a mentor <Icon name="arrow" />
						</button>
					)}
				</>
			)}
		</div>
	);
}
