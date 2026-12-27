import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Art.tsx";
import { theme } from "./Globe.tsx";
import { QuestClaim, useQuestFilter } from "./QuestClaim.tsx";
import {
	type Act,
	BLEND_PLANET,
	BLEND_BORROW,
	questCode,
	type Quest,
	type Status,
} from "./game.ts";
import type { BlendPosition } from "./blend.ts";
import { missions, blendProgress } from "./blendMissions.ts";

type Check = "idle" | "checking" | "unavailable" | BlendPosition;

export function BlendQuest({
	wallet,
	status,
	quests,
	playable,
	syncingClaim,
	act,
}: {
	wallet: string;
	status: Status | null;
	quests: Quest[];
	playable: boolean;
	syncingClaim?: number;
	act: Act;
}) {
	const [result, setResult] = useState<Check>("idle");
	const { hideCompleted, filter } = useQuestFilter();
	const pendingReturn = useRef(false);
	const request = useRef(0);
	const check = useCallback(async () => {
		if (!wallet) return;
		const id = ++request.current;
		setResult("checking");
		try {
			const { checkBlend } = await import("./wallet.ts");
			const position = await checkBlend(wallet);
			if (request.current === id) setResult(position);
		} catch {
			if (request.current === id) setResult("unavailable");
		}
	}, [wallet]);

	// Check once on return from our link. No background polling or wallet prompt.
	useEffect(() => {
		function returned() {
			if (!pendingReturn.current || document.hidden) return;
			pendingReturn.current = false;
			void check();
		}
		window.addEventListener("focus", returned);
		document.addEventListener("visibilitychange", returned);
		return () => {
			request.current++;
			window.removeEventListener("focus", returned);
			document.removeEventListener("visibilitychange", returned);
		};
	}, [check]);

	const onBlend = status?.location.planet === BLEND_PLANET;
	const completed = (id: number) =>
		syncingClaim === id || status?.claimed.some((c) => c.rule.id === id);
	const finished = quests.filter((q) => completed(q.id)).length;
	const position = typeof result === "object" ? result : null;
	const preview = quests.length < missions.length;
	return (
		<div className="blend-quest" style={theme(BLEND_PLANET)}>
			<div className="box itinerary">
				<small style={theme(BLEND_PLANET)}>Blend · Testnet v2.1</small>
				<p>
					Use the same wallet and test assets only. Return here to check your
					position and claim each reward. Collateral counts toward supply.
				</p>
				{status && !onBlend && quests.length > finished && (
					<p>Travel to Blend first to claim XP.</p>
				)}
				<a
					className="simulate"
					href="https://testnet.blend.capital/"
					target="_blank"
					rel="noopener noreferrer"
					onClick={() => {
						pendingReturn.current = true;
					}}
				>
					Open Blend Testnet <Icon name="external" size={15} />
				</a>
				{wallet && (
					<>
						<button
							type="button"
							disabled={!playable || result === "checking"}
							onClick={() => void check()}
						>
							<Icon name="refresh" />{" "}
							{result === "checking" ? "Checking position…" : "Check position"}
						</button>
						<div role="status" className="blend-status">
							{result === "unavailable" && (
								<strong className="blend-error">
									Couldn’t verify the v2.1 pool or position. Please try again
									later.
								</strong>
							)}
							{position && (
								<>
									<strong className="blend-success">
										{position.supplied.length
											? `Supplied · ${position.supplied.join(" · ")}`
											: "No eligible supply found."}
									</strong>
									<div className="meta">
										{position.debtFree
											? "No pool debt"
											: position.borrowed.length
												? `Borrowed · ${position.borrowed.join(" · ")}`
												: "Outstanding pool debt"}
									</div>
								</>
							)}
						</div>
					</>
				)}
			</div>
			{quests.length > 0 && (
				<div className="mission-heading">
					<div>
						<h3>Blend quests</h3>
						<div className="mission-progress">
							{finished} of {quests.length} completed
						</div>
					</div>
					{filter}
				</div>
			)}
			{missions.map(({ id, goal }) => {
				const quest = quests.find((q) => q.id === id);
				const claimed = completed(id);
				if (!quest || (hideCompleted && claimed)) return null;
				const { ready, hint, prerequisite } = blendProgress(
					id,
					position,
					status,
				);
				const locked = status && status.level < quest.min_level;
				return (
					<article
						className="box blend-mission"
						key={id}
						aria-label={quest.name}
					>
						<small>
							{questCode(id)} · {quest.difficulty === 1 ? "Easy" : "Medium"} ·{" "}
							{claimed
								? "Claimed"
								: !status
									? "Register to begin"
									: locked || prerequisite
										? "Locked"
										: ready && onBlend
											? "Verified"
											: "Available"}
						</small>
						<h3>{quest.name}</h3>
						{claimed ? (
							<strong className="blend-success">
								XP claimed · Position verified
							</strong>
						) : (
							<>
								<p>{goal}</p>
								{id === BLEND_BORROW && (
									<p className="blend-caution">
										Testnet only. Interest accrues while you borrow. If your
										collateral falls below the required level, you risk
										liquidation.
									</p>
								)}
								<div className="meta">
									Level {quest.min_level} · +{quest.xp} XP · {quest.energy}{" "}
									energy
								</div>
								{locked && (
									<strong>Reach level {quest.min_level} to unlock</strong>
								)}
								{status && !locked && hint && (
									<span className={ready ? "blend-success" : "meta"}>
										{hint}
									</span>
								)}
								{ready && status && onBlend && !locked && (
									<QuestClaim
										{...{ quest, status, playable, act, syncingClaim }}
									/>
								)}
							</>
						)}
					</article>
				);
			})}
			{preview && (
				<div className="box blend-preview">
					<small>Quest preview</small>
					<p className="meta">
						You can check your position now. XP requires a game contract upgrade
						for these quests.
					</p>
					{missions
						.filter((m) => !quests.some((q) => q.id === m.id))
						.map((m) => (
							<div key={m.id}>
								<strong>
									{questCode(m.id)} · {m.name}
								</strong>
								<p>{m.goal}</p>
								{position && (
									<p className="meta">
										{blendProgress(m.id, position, status).hint}
									</p>
								)}
							</div>
						))}
				</div>
			)}
		</div>
	);
}
