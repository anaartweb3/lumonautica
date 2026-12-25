import { useLayoutEffect, useRef } from "react";
import { Control, Icon } from "./Art.tsx";
import { Globe, theme } from "./Globe.tsx";
import { useSky } from "./artwork.ts";
import {
	type Feedback,
	type Planet,
	type Problem,
	type Quest,
	type Status,
	threshold,
} from "./game.ts";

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

export function ClaimReward({
	rule,
	before,
	status,
	dismiss,
	moving,
}: {
	rule: Quest;
	before: Status;
	status: Status | null;
	dismiss: () => void;
	moving: boolean;
}) {
	const sky = useSky();
	return (
		<div className="reward" data-moving={moving}>
			<div className="reward-sky" style={sky}>
				<img alt="" src="/mark.svg" width={72} height={72} />
				<strong>+{rule.xp} XP</strong>
			</div>
			<small>G{String(rule.id).padStart(2, "0")} · Stellar Testnet</small>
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
