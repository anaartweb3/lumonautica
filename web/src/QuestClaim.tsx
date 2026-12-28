import type { Receipt } from "./soroban.ts";
import { useState } from "react";
import type { Act, Quest, Status } from "./game.ts";

const filterKey = "lumonautica:hideCompleted";

export function useQuestFilter() {
	const [hideCompleted, setHideCompleted] = useState(() => {
		try {
			return localStorage.getItem(filterKey) === "true";
		} catch {
			return false;
		}
	});
	function changeFilter(hide: boolean) {
		setHideCompleted(hide);
		try {
			localStorage.setItem(filterKey, String(hide));
		} catch {
			// The switch still works when browser storage is unavailable.
		}
	}
	const filter = (
		<label className="quest-filter">
			Hide completed
			<input
				type="checkbox"
				role="switch"
				aria-checked={hideCompleted}
				checked={hideCompleted}
				onChange={(e) => changeFilter(e.currentTarget.checked)}
			/>
		</label>
	);
	return { hideCompleted, filter };
}

export function QuestClaim({
	quest,
	status,
	playable,
	act,
	syncingClaim,
	receipt,
}: {
	quest: Quest;
	status: Status;
	playable: boolean;
	act: Act;
	syncingClaim?: number;
	receipt?: Receipt;
}) {
	if (status.location.planet !== quest.home) return null;
	if (syncingClaim === quest.id)
		return (
			<p role="status">
				XP claimed. Refresh from Testnet to update your profile.
			</p>
		);
	const missing = quest.energy - status.player.energy;
	if (missing > 0) {
		const ready = new Date(
			(Number(status.player.clock) + 360 * missing) * 1000,
		);
		return <p>Ready around {ready.toLocaleTimeString()}</p>;
	}
	return (
		<button
			type="button"
			className="primary"
			disabled={!playable}
			onClick={() =>
				receipt
					? act("claim_soroban", quest.id, receipt.proof, receipt.signature)
					: act("claim_xp", quest.id)
			}
		>
			Claim XP
		</button>
	);
}
