import { useLayoutEffect, useRef } from "react";
import { Control, Icon } from "./Art.tsx";
import type { Feedback, Problem } from "./game.ts";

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
