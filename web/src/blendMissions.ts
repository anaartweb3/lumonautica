import type { BlendPosition } from "./blend.ts";
import {
	BLEND_XLM,
	BLEND_USDC,
	BLEND_DIVERSITY,
	BLEND_WITHDRAWAL,
	BLEND_COLLATERAL,
	BLEND_BORROW,
	BLEND_DEBT_FREE,
	blendPrerequisite,
	type Status,
} from "./game.ts";

export const missions = [
	{ id: BLEND_XLM, name: "Blend supplier", goal: "Supply test XLM." },
	{ id: BLEND_USDC, name: "USDC supplier", goal: "Supply test USDC." },
	{
		id: BLEND_DIVERSITY,
		name: "Diversified supplier",
		goal: "Supply three different assets at once. Choose from XLM, USDC, wETH and wBTC.",
	},
	{
		id: BLEND_WITHDRAWAL,
		name: "First withdrawal",
		goal: "Claim B01 or B02. Clear all pool debt, then fully withdraw that asset, including any collateral.",
	},
	{
		id: BLEND_COLLATERAL,
		name: "Collateral ready",
		goal: "Use test XLM, USDC, wETH or wBTC as collateral. You can claim without borrowing.",
	},
	{
		id: BLEND_BORROW,
		name: "First loan",
		goal: "Borrow a test asset against collateral. Claim B06 while your loan is open, before you repay.",
	},
	{
		id: BLEND_DEBT_FREE,
		name: "Debt free",
		goal: "After claiming B06, repay every loan in this pool, including interest. Check your position again.",
	},
] as const;

// Advisory feedback only. The contract re-reads Blend in the claim transaction.
export function blendProgress(
	id: number,
	position: BlendPosition | null,
	status: Status | null,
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
			if (!debtFree)
				return { ready: false, hint: "Clear all pool debt first." };
			const ready = !!(
				(xlm && !supplied.includes("XLM")) ||
				(usdc && !supplied.includes("USDC"))
			);
			const asset = xlm && usdc ? "XLM or USDC" : xlm ? "XLM" : "USDC";
			return {
				ready,
				hint: ready
					? "Supply closed · No pool debt"
					: `Fully withdraw ${asset} to qualify.`,
			};
		}
		case BLEND_COLLATERAL:
			return {
				ready: collateral.length > 0,
				hint: collateral.length
					? `Collateral · ${collateral.join(" · ")}`
					: "No eligible collateral yet.",
			};
		case BLEND_BORROW:
			return {
				ready: borrowed.length > 0,
				hint: borrowed.length
					? `Borrowed · ${borrowed.join(" · ")}`
					: "No eligible loan open.",
			};
		case BLEND_DEBT_FREE:
			return {
				ready: debtFree,
				hint: debtFree
					? "All pool debt cleared."
					: "Pool debt remains. Check for interest.",
			};
		default:
			return { ready: false, hint: "" };
	}
}
