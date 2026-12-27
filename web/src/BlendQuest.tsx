import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Art.tsx";
import { theme } from "./Globe.tsx";
import { QuestClaim } from "./QuestClaim.tsx";
import { type Act, BLEND_PLANET, type Quest, type Status } from "./game.ts";

type Check = "idle" | "checking" | "found" | "empty" | "unavailable";

export function BlendQuest({
	wallet,
	status,
	quest,
	playable,
	syncingClaim,
	act,
}: {
	wallet: string;
	status: Status | null;
	quest?: Quest;
	playable: boolean;
	syncingClaim?: number;
	act: Act;
}) {
	const [result, setResult] = useState<Check>("idle");
	const pendingReturn = useRef(false);
	const request = useRef(0);
	const check = useCallback(async () => {
		if (!wallet) return;
		const id = ++request.current;
		setResult("checking");
		try {
			const { checkBlend } = await import("./wallet.ts");
			const supplied = await checkBlend(wallet);
			if (request.current === id) setResult(supplied ? "found" : "empty");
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

	const claimed =
		quest &&
		(status?.claimed.some((c) => c.rule.id === quest.id) ||
			syncingClaim === quest.id);
	const onBlend = status?.location.planet === BLEND_PLANET;
	return (
		<article className="box itinerary blend-quest" style={theme(BLEND_PLANET)}>
			<small style={theme(BLEND_PLANET)}>
				{quest?.active ? "B01 · Easy" : "Position check"} · Testnet v2.1
			</small>
			<h3>{quest?.name ?? "Blend supplier"}</h3>
			{quest?.active && (
				<div className="meta">
					Level {quest.min_level} · +{quest.xp} XP · {quest.energy} energy
				</div>
			)}
			{claimed ? (
				<strong className="blend-success">XP claimed · Supply verified</strong>
			) : (
				<>
					<p>
						Use the same wallet to supply test XLM in Blend’s{" "}
						<strong>Testnet v2.1</strong> pool. Existing supplies and collateral
						count. No borrowing required.
					</p>
					{quest?.active ? (
						<p>
							{status && !onBlend && "Travel to Blend first. "}Keep XLM supplied
							until you claim here.
						</p>
					) : (
						<p className="meta">
							You can check your position now. XP requires a game contract
							upgrade.
						</p>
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
								{result === "checking"
									? "Checking position…"
									: "Check XLM supply"}
							</button>
							<div role="status" className="blend-status">
								{result === "found" && (
									<strong className="blend-success">
										XLM supply detected in Testnet v2.1
									</strong>
								)}
								{result === "empty" &&
									"No XLM supply found. Check the wallet and pool, then try again after Blend confirms."}
								{result === "unavailable" && (
									<strong className="blend-error">
										Couldn’t verify the v2.1 pool or position. Please try again
										later.
									</strong>
								)}
							</div>
						</>
					)}
					{quest?.active && status && onBlend && result === "found" && (
						<QuestClaim {...{ quest, status, playable, act, syncingClaim }} />
					)}
				</>
			)}
		</article>
	);
}
