import { useLayoutEffect, useRef } from "react";
import { Control, Icon } from "./Art.tsx";
import { Globe, theme } from "./Globe.tsx";
import { useSky } from "./artwork.ts";
import type { Feedback, Planet, Problem, Status } from "./game.ts";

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
