import { useEffect, useRef, useState } from "react";
import { type Act, type Quest, type Status, questCode, S02 } from "./game.ts";
import { Icon } from "./Art.tsx";
import type { Receipt } from "./soroban.ts";
import { QuestClaim } from "./QuestClaim.tsx";

export function SorobanQuest({
	quest,
	status,
	wallet,
	playable,
	act,
	syncingClaim,
	enabled,
}: {
	quest: Quest;
	status: Status;
	wallet: string;
	playable: boolean;
	act: Act;
	syncingClaim?: number;
	enabled: boolean;
}) {
	const [value, setValue] = useState("");
	const [receipt, setReceipt] = useState<Receipt | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const pending = useRef<AbortController | null>(null);
	const tx = value.trim().toLowerCase();
	const code = questCode(quest.id);
	useEffect(() => () => pending.current?.abort(), []);
	useEffect(() => {
		if (!receipt) return;
		// Refresh early. The contract enforces the actual ledger deadline.
		const timer = setTimeout(() => {
			setReceipt(null);
			setError("Check the transaction again for a fresh verification.");
		}, 240_000);
		return () => clearTimeout(timer);
	}, [receipt]);
	if (!enabled)
		return (
			<p className="meta">
				Transaction verification is offline. Try again later.
			</p>
		);
	if (status.location.planet !== quest.home)
		return (
			<p className="claim-location">Land on Soroban to verify and claim XP.</p>
		);
	const claimProps = { quest, status, playable, act, syncingClaim };
	if (syncingClaim === quest.id || status.player.energy < quest.energy)
		return <QuestClaim {...claimProps} />;
	async function check() {
		if (pending.current) return;
		if (!/^[a-f0-9]{64}$/.test(tx))
			return setError(
				"Enter the 64 hexadecimal characters of your transaction hash.",
			);
		const controller = new AbortController();
		pending.current = controller;
		setBusy(true);
		setError("");
		try {
			const res = await fetch("/api/soroban/verify", {
				method: "POST",
				headers: { "Content-Type": "application/json", "X-Game": "1" },
				body: JSON.stringify({ id: quest.id, wallet, tx }),
				cache: "no-store",
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(30000),
				]),
			});
			if (res.status === 422) {
				const data = await res.json();
				if (
					typeof data.error === "string" &&
					data.error.length > 0 &&
					data.error.length < 240
				)
					return setError(data.error);
			}
			if (!res.ok) throw Error();
			const data: Receipt = await res.json();
			const [{ pool }, { bytes, proofValue }] = await Promise.all([
				import("./blend.ts"),
				import("./soroban.ts"),
			]);
			if (
				data.proof.tx !== tx ||
				(quest.id === S02 && data.proof.target !== pool)
			)
				throw Error();
			proofValue(data.proof);
			bytes(data.signature, 64);
			if (!controller.signal.aborted) setReceipt(data);
		} catch {
			if (!controller.signal.aborted)
				setError(
					"Verification is temporarily unavailable. Try again with the same hash. You don’t need to repeat the transaction.",
				);
		} finally {
			pending.current = null;
			setBusy(false);
		}
	}
	return (
		<form
			className="soroban-proof"
			onSubmit={(event) => {
				event.preventDefault();
				if (!receipt && playable) void check();
			}}
		>
			<label>
				{code} · Testnet transaction hash
				<input
					autoComplete="off"
					autoCapitalize="none"
					spellCheck={false}
					value={value}
					placeholder="Paste the 64-character hash"
					disabled={busy}
					onChange={(event) => {
						setValue(event.currentTarget.value);
						setReceipt(null);
						setError("");
					}}
				/>
			</label>
			{error && (
				<p className="field-error" role="alert">
					{error}
				</p>
			)}
			{receipt ? (
				<>
					<p className="proof-verified" role="status">
						<Icon name="check" size={18} />
						Verified · Ledger {receipt.proof.ledger}
					</p>
					<QuestClaim {...claimProps} receipt={receipt} />
				</>
			) : (
				<button type="submit" disabled={!playable || busy || !tx}>
					{busy ? "Checking Testnet…" : "Verify transaction"}
				</button>
			)}
		</form>
	);
}
