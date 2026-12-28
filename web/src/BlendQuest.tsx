import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Art.tsx";
import { theme } from "./Globe.tsx";
import {
	ClaimDestination,
	QuestClaim,
	QuestLabel,
	useQuestFilter,
} from "./QuestClaim.tsx";
import {
	type Act,
	BLEND_PLANET,
	BLEND_BORROW,
	BLEND_WITHDRAWAL,
	BLEND_COLLATERAL,
	short,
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
	const request = useRef(0);
	const check = useCallback(async () => {
		if (!wallet) return;
		const id = ++request.current;
		setResult("checking");
		try {
			const { checkBlend, estimateBlendDebt } = await import("./wallet.ts");
			const position = await checkBlend(wallet);
			if (request.current !== id) return;
			setResult(position);
			// Show verified positions immediately, then add the estimated amounts.
			if (position.borrowed.length) {
				const borrowed = await estimateBlendDebt(position.borrowed);
				if (request.current === id) setResult({ ...position, borrowed });
			}
		} catch {
			if (request.current === id) setResult("unavailable");
		}
	}, [wallet]);

	// Opening Blend and manual Testnet refreshes both request a new position.
	// Background game syncs don't poll the pool. Ignore stale in-flight responses.
	useEffect(() => {
		if (!document.hidden) void check();
		return () => {
			request.current++;
		};
	}, [check]);

	// Also handle returning from a Blend tab opened independently of our link.
	useEffect(() => {
		if (!wallet || !playable) return;
		let frame = 0;
		function returned() {
			cancelAnimationFrame(frame);
			if (!document.hidden) frame = requestAnimationFrame(() => void check());
		}
		window.addEventListener("focus", returned);
		document.addEventListener("visibilitychange", returned);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("focus", returned);
			document.removeEventListener("visibilitychange", returned);
		};
	}, [check, wallet, playable]);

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
												? `Owed · ${position.borrowed.map(({ asset, amount }) => (amount ? `≈ ${amount} ${asset}` : asset)).join(" · ")}`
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
				const { ready, hint, prerequisite, blockedByRule, closedWhileBlocked } =
					blendProgress(id, position, status, quest.version);
				const locked = status && status.level < quest.min_level;
				const canClaim =
					!!status &&
					!claimed &&
					!locked &&
					ready &&
					status.player.energy >= quest.energy;
				return (
					<article
						className="box blend-mission"
						key={id}
						aria-label={quest.name}
					>
						<QuestLabel
							quest={quest}
							ready={canClaim}
							stage={
								claimed
									? "Claimed"
									: !status
										? "Register to begin"
										: locked || prerequisite || blockedByRule
											? "Locked"
											: ready && onBlend
												? "Verified"
												: "Available"
							}
						/>
						<h3>{quest.name}</h3>
						{claimed ? (
							<strong className="blend-success">
								XP claimed · Position verified
							</strong>
						) : (
							<>
								{closedWhileBlocked ? (
									<>
										<strong className="blend-success" role="status">
											{closedWhileBlocked} supply closed
										</strong>
										<p>
											No further withdrawal needed. The current Testnet contract
											still requires zero pool debt.
										</p>
									</>
								) : (
									<p>
										{id === BLEND_WITHDRAWAL && quest.version === 1
											? "The current Testnet rule requires a closed XLM (B01) or USDC (B02) supply and zero pool debt."
											: id === BLEND_COLLATERAL && quest.version === 1
												? quest.description
												: goal}
									</p>
								)}
								{id === BLEND_WITHDRAWAL &&
									!closedWhileBlocked &&
									!ready &&
									!position?.debtFree && (
										<p className="blend-caution">
											Withdrawing collateral can put an open loan at risk of
											liquidation. Check your borrow limit in Blend before
											withdrawing.
										</p>
									)}
								{id === BLEND_BORROW && (
									<p className="blend-caution">
										Testnet only. Loans accrue interest. Low collateral can lead
										to liquidation.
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
								{status &&
									!locked &&
									id === BLEND_BORROW &&
									!ready &&
									wallet && (
										<button
											type="button"
											disabled={!playable || result === "checking"}
											onClick={() => void check()}
										>
											<Icon name="refresh" />
											{result === "checking"
												? "Checking loan…"
												: `Recheck loan · ${short(wallet)}`}
										</button>
									)}
								{canClaim && !onBlend && <ClaimDestination planet="Blend" />}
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
