import type { Act, Quest, Status } from "./game.ts";

export function QuestClaim({
	quest,
	status,
	playable,
	act,
	syncingClaim,
}: {
	quest: Quest;
	status: Status;
	playable: boolean;
	act: Act;
	syncingClaim?: number;
}) {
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
			onClick={() => act("claim_xp", quest.id)}
		>
			Claim XP
		</button>
	);
}
