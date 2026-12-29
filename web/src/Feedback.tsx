import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Control, Icon } from "./Art.tsx";
import { Globe, theme } from "./Globe.tsx";
import { useSky } from "./artwork.ts";
import type { TransactionStage } from "./wallet.ts";
import {
	type Action,
	type Feedback,
	type Planet,
	type Problem,
	type Quest,
	type Status,
	questCode,
	threshold,
} from "./game.ts";

export const confirmations = {
	request_mentor: "Mentorship request sent",
	answer_mentor: "Mentorship decision recorded",
	cancel_mentor: "Mentorship request cancelled",
	end_mentorship: "Mentorship ended",
	register: "Registration confirmed",
	travel: "Flight complete",
	claim_xp: "XP claimed",
	claim_soroban: "XP claimed",
	create_guild: "Guild created",
	join: "Guild joined",
	apply: "Guild application sent",
	withdraw_request: "Application withdrawn",
	approve: "Member admitted",
	reject: "Application declined",
	change_role: "Member role updated",
	remove: "Member removed",
	leave: "You left the guild",
	recruitment: "Recruitment updated",
	offer_leadership: "Leadership offer updated",
	accept_leadership: "Leadership accepted",
} satisfies Record<Action, string>;

const stages = {
	checking: [
		"Preparing transaction",
		"Checking your account and the game contract.",
	],
	simulating: [
		"Estimating the fee",
		"Testnet is simulating your action. Nothing submitted yet.",
	],
	approval: ["Waiting for", "Review the transaction in your wallet."],
	verifying: ["Approved in", "Rechecking your account and the game contract."],
	submitting: ["Sending to Testnet", "Your wallet approval is complete."],
	confirming: [
		"Waiting for Testnet",
		"Transaction submitted. You can keep exploring.",
	],
	syncing: ["Confirmed on Testnet", "Updating your game progress."],
} satisfies Record<TransactionStage, [string, string]>;

const secondsSince = (start: number) =>
	Math.floor((performance.now() - start) / 1000);

export function TransactionProgress({
	walletName,
	stage,
	hash,
	confirmation,
	since,
	moving,
	floating,
}: {
	walletName: string;
	stage: TransactionStage;
	hash?: string;
	confirmation: string;
	since: number;
	moving: boolean;
	floating: boolean;
}) {
	const [seconds, setSeconds] = useState(() => secondsSince(since));
	useEffect(() => {
		const timer = setInterval(() => setSeconds(secondsSince(since)), 1000);
		return () => clearInterval(timer);
	}, [since]);
	const [title, detail] = stages[stage];
	const slow = stage === "confirming" && seconds >= 10;
	return (
		<div
			className={floating ? "tx-progress toast" : "tx-progress"}
			data-moving={moving}
		>
			<span className="tx-orbit" aria-hidden="true">
				<Icon
					name={
						stage === "syncing"
							? "check"
							: stage === "approval"
								? "wallet"
								: "star"
					}
				/>
			</span>
			<div>
				<div role="status" aria-atomic="true">
					<strong>
						{stage === "syncing" && confirmation ? confirmation : title}
						{(stage === "approval" || stage === "verifying") &&
							` ${walletName}`}
					</strong>
					{slow
						? "Still checking for confirmation. No need to sign again."
						: detail}
				</div>
				{slow && hash && /^[0-9a-f]{64}$/.test(hash) && (
					<a
						href={`https://stellar.expert/explorer/testnet/tx/${hash}`}
						target="_blank"
						rel="noopener noreferrer"
					>
						View on Stellar Expert <Icon name="external" size={14} />
					</a>
				)}
			</div>
			{seconds > 0 && <span aria-hidden="true">{seconds}s</span>}
		</div>
	);
}

function RewardProgress({
	before,
	status,
	xp,
}: {
	before: Status;
	status: Status;
	xp: number;
}) {
	const { level, player } = status;
	const total = BigInt(player.xp);
	const progress = Number(total - threshold(level));
	const goal = Number(threshold(level + 1) - threshold(level));
	const levels = level - before.level;
	const guildCredit =
		levels > 0 &&
		player.guild > 0 &&
		player.guild === before.player.guild &&
		player.generation === before.player.generation &&
		total === BigInt(before.player.xp) + BigInt(xp);
	return (
		<div className="reward-progress">
			{levels > 0 && (
				<strong>
					Level {level} reached! · {player.xp} XP total
				</strong>
			)}
			<div className="reward-level">
				<span>Level {level}</span>
				<span>
					{progress} / {goal} XP
				</span>
			</div>
			<progress
				aria-label={`Progress to level ${level + 1}`}
				value={progress}
				max={goal}
			/>
			{guildCredit && (
				<p>
					Guild #{player.guild} gained {levels}{" "}
					{levels === 1 ? "level" : "levels"}.
				</p>
			)}
		</div>
	);
}

function GalaxyComplete({ total }: { total: number }) {
	return (
		<div className="galaxy-complete">
			<div className="victory-emblem">
				<img alt="" src="/mark.svg" width={72} height={72} />
				<svg
					aria-hidden="true"
					width="270"
					height="80"
					viewBox="-135 -40 270 80"
					fill="currentColor"
				>
					{[1, -1].map((side) => (
						<g key={side} transform={`scale(${side} 1)`}>
							<path
								d="M47 13 Q83 25 128 -3"
								fill="none"
								stroke="currentColor"
								opacity=".45"
							/>
							<circle cx="55" cy="15" r="2" />
							<circle cx="108" cy="8" r="2.5" />
							<path d="M81 4l2 9 8 2-8 2-2 9-2-9-8-2 8-2Z M64 -28l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
						</g>
					))}
				</svg>
			</div>
			<h3>Galaxy complete!</h3>
			<p>
				{total} of {total} quests claimed
			</p>
		</div>
	);
}

export function ClaimReward({
	rule,
	before,
	completedTotal,
	status,
	dismiss,
	moving,
}: {
	rule: Quest;
	before: Status;
	completedTotal: number;
	status: Status | null;
	dismiss: () => void;
	moving: boolean;
}) {
	const sky = useSky();
	return (
		<div className="reward" data-moving={moving}>
			<div className="reward-sky" style={sky}>
				{completedTotal > 0 ? (
					<GalaxyComplete total={completedTotal} />
				) : (
					<img alt="" src="/mark.svg" width={72} height={72} />
				)}
				<strong>+{rule.xp} XP</strong>
			</div>
			<small>{questCode(rule.id, rule.home)} · Stellar Testnet</small>
			<h3>{rule.name}</h3>
			<div role="status" aria-atomic="true">
				{status ? (
					<RewardProgress before={before} status={status} xp={rule.xp} />
				) : (
					<p>Claim confirmed. Waiting for your updated Testnet profile.</p>
				)}
			</div>
			<button className="primary" type="button" onClick={dismiss}>
				Continue <Icon name="arrow" />
			</button>
		</div>
	);
}

export function Welcome({
	name,
	status,
	genesis,
	quests,
}: {
	name: string;
	status: Status | null;
	genesis: Planet;
	quests: () => void;
}) {
	const sky = useSky();
	return (
		<div className="welcome">
			<div
				className="horizon"
				aria-hidden="true"
				style={{ ...sky, ...theme(genesis.art) }}
			>
				<div>
					<Globe art={genesis.art} diameter={460} moving={false} />
				</div>
			</div>
			<h3>
				Welcome, <span className="welcome-name">{name}!</span>
			</h3>
			<p>Your journey starts on {genesis.name} · Stellar&nbsp;Testnet</p>
			{status ? (
				<>
					<div className="starting-stats">
						<span>
							<Icon name="star" />
							Level {status.level}
						</span>
						<span>{status.player.xp} XP</span>
						<span>
							<Icon name="energy" />
							{status.player.energy} energy
						</span>
					</div>
					<button type="button" className="primary" onClick={quests}>
						View {genesis.name} quests <Icon name="arrow" />
					</button>
				</>
			) : (
				<p role="status">
					You’re registered. Waiting for your Testnet profile.
				</p>
			)}
		</div>
	);
}

export function ErrorAlert({
	problem,
	dismiss,
}: {
	problem: Problem;
	dismiss?: () => void;
}) {
	return (
		<div className="error-alert" role="alert" aria-atomic="true">
			<Icon name="warning" size={22} />
			<div>
				<strong>{problem.title}</strong>
				<div>{problem.detail}</div>
				{problem.code && <code>Error code · {problem.code}</code>}
			</div>
			{dismiss && (
				<Control title="Dismiss error" icon="close" onClick={dismiss} />
			)}
		</div>
	);
}

export function FeedbackBanner({
	message,
	floating,
	dismiss,
}: {
	message: Feedback;
	floating: boolean;
	dismiss?: () => void;
}) {
	const footer = useRef<HTMLDivElement>(null);
	// Reveal new errors once, leaving the form and recovery controls scrollable.
	useLayoutEffect(() => {
		if (typeof message !== "string")
			footer.current?.scrollIntoView({ block: "nearest" });
	}, [message]);
	if (!message) return null;
	if (typeof message !== "string")
		return (
			<div
				ref={floating ? null : footer}
				className={floating ? "toast alert-toast" : "alert-footer"}
			>
				<ErrorAlert problem={message} dismiss={dismiss} />
			</div>
		);
	return (
		<div role="status" className={floating ? "toast float" : "message"}>
			{message}
			{floating && dismiss && (
				<Control title="Dismiss" icon="close" onClick={dismiss} />
			)}
		</div>
	);
}
