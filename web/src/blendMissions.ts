import type { BlendPosition } from "./blend.ts";
import {
	BLEND_XLM,
	BLEND_USDC,
	BLEND_DIVERSITY,
	BLEND_WITHDRAWAL,
	BLEND_COLLATERAL,
	BLEND_BORROW,
	blendPrerequisite,
	blendUsdcGoal,
	type Status,
} from "./game.ts";

export const missions = [
	{ id: BLEND_XLM, name: "Blend supplier", goal: "Supply test XLM." },
	{ id: BLEND_USDC, name: "USDC supplier", goal: blendUsdcGoal },
	{
		id: BLEND_DIVERSITY,
		name: "Diversified supplier",
		goal: "Supply three different assets at once. Choose from XLM, USDC, wETH and wBTC.",
	},
	{
		id: BLEND_WITHDRAWAL,
		name: "First withdrawal",
		goal: "Claim B01 for XLM or B02 for USDC. Then close one matching supply, including any collateral. Other loans don’t affect eligibility.",
	},
	{
		id: BLEND_COLLATERAL,
		name: "Collateral ready",
		goal: "Use two different assets as collateral at once. Choose from XLM, USDC, wETH and wBTC. No loan required.",
	},
	{
		id: BLEND_BORROW,
		name: "First loan",
		goal: "Borrow a test asset against collateral. Claim B06 while your loan is open, before you repay.",
	},
] as const;

// Advisory feedback only. The contract re-reads Blend in the claim transaction.
export function blendProgress(
	id: number,
	position: BlendPosition | null,
	status: Status | null,
	version?: number,
) {
	const prerequisite = blendPrerequisite(id, status);
	if (prerequisite)
		return { ready: false, prerequisite, hint: `Claim ${prerequisite} first.` };
	if (!position) return { ready: false, hint: "" };
	const { supplied, collateral, borrowed, debtFree } = position;
	switch (id) {
		case BLEND_XLM:
		case BLEND_USDC: {
			const asset = id === BLEND_XLM ? "XLM" : "USDC";
			const ready = supplied.includes(asset);
			return {
				ready,
				hint: ready ? `${asset} supplied` : `No ${asset} supplied`,
			};
		}
		case BLEND_DIVERSITY:
			return {
				ready: supplied.length >= 3,
				hint: `${Math.min(3, supplied.length)} of 3 distinct assets supplied`,
			};
		case BLEND_WITHDRAWAL: {
			const xlm = status?.claimed.some((c) => c.rule.id === BLEND_XLM);
			const usdc = status?.claimed.some((c) => c.rule.id === BLEND_USDC);
			// A matching supply can be closed even when the legacy debt rule blocks XP.
			// supplied includes collateral and only a previously claimed asset counts.
			const closed =
				xlm && !supplied.includes("XLM")
					? "XLM"
					: usdc && !supplied.includes("USDC")
						? "USDC"
						: null;
			if (version === 1 && !debtFree)
				return {
					ready: false,
					blockedByRule: true,
					closedWhileBlocked: closed,
					hint: "Wait for the Testnet upgrade to claim B04 with an open loan.",
				};
			if (version !== undefined && version !== 1 && version !== 2)
				return {
					ready: false,
					blockedByRule: true,
					hint: "Unrecognized B04 rule.",
				};
			if (closed) return { ready: true, hint: `${closed} supply closed` };
			const assets = xlm && usdc ? "XLM and USDC" : xlm ? "XLM" : "USDC";
			return { ready: false, hint: `Still supplied · ${assets}` };
		}
		case BLEND_COLLATERAL: {
			// The deployed rule determines the threshold until the next upgrade.
			const target = version === 1 ? 1 : 2;
			const assets = [...new Set(collateral)];
			return {
				ready: assets.length >= target,
				hint: `${Math.min(assets.length, target)} of ${target} collateral ${target === 1 ? "asset" : "assets"}${assets.length ? ` · ${assets.join(" · ")}` : ""}`,
			};
		}
		case BLEND_BORROW:
			return {
				ready: borrowed.length > 0,
				hint: borrowed.length
					? `Borrowed · ${borrowed.map((loan) => loan.asset).join(" · ")}`
					: "No eligible loan open.",
			};
		default:
			return { ready: false, hint: "" };
	}
}
