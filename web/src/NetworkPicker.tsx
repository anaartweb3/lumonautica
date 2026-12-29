import { useEffect, useEffectEvent, useState } from "react";
import type { NetworkName, WalletNetwork, WalletProvider } from "./wallet.ts";
import { Icon } from "./Art.tsx";
import { ErrorAlert } from "./Feedback.tsx";

type Props = {
	provider?: WalletProvider;
	active: NetworkName;
	onSelect: (target: NetworkName) => void;
} & (
	| { mode: "visitor" | "connected" }
	| { mode: "connect"; onCancel: () => void }
);

export function NetworkPicker(props: Props) {
	const { active, mode, onSelect, provider } = props;
	const wallet = provider?.name ?? "Varial";
	const messages: Record<WalletNetwork, string> = {
		Testnet: `${wallet} is on Testnet`,
		Mainnet: `${wallet} is on Mainnet`,
		Other: `${wallet} is on a different network`,
		Missing: `${wallet} was not detected. Open this site in a browser with ${wallet} installed.`,
		Unavailable: `Couldn’t read ${wallet}’s network. Unlock the wallet and check again.`,
	};
	const [request, select] = useState<{ name: NetworkName } | null>(
		mode === "connect" ? { name: "Testnet" } : null,
	);
	const target = request?.name;
	const [reported, report] = useState<WalletNetwork | null>(null);
	const selectNetwork = useEffectEvent(onSelect);
	useEffect(() => {
		const target = request?.name;
		if (mode === "visitor") {
			// The session monitor can detect a switch before this dialog does.
			// Finish the requested map change without further wallet checks.
			if (target) selectNetwork(target);
			return;
		}
		let closed = false,
			checking = false;
		async function check() {
			if (checking || document.hidden || closed) return;
			checking = true;
			let timeout: ReturnType<typeof setTimeout> | undefined;
			try {
				const result = await Promise.race([
					import("./wallet.ts").then((sdk) => sdk.walletNetwork(provider)),
					new Promise<WalletNetwork>((resolve) => {
						timeout = setTimeout(() => resolve("Unavailable"), 5000);
					}),
				]);
				if (closed) return;
				report(result);
				if (target && result === target) selectNetwork(target);
			} catch {
				if (!closed) report("Unavailable");
			} finally {
				clearTimeout(timeout);
				checking = false;
			}
		}
		void check();
		const interval = target ? setInterval(check, 2000) : undefined;
		window.addEventListener("focus", check);
		document.addEventListener("visibilitychange", check);
		return () => {
			closed = true;
			clearInterval(interval);
			window.removeEventListener("focus", check);
			document.removeEventListener("visibilitychange", check);
		};
	}, [mode, request, provider]);
	return (
		<>
			{target ? (
				<>
					{mode === "connect" && provider ? (
						<p>
							Switch to Stellar Testnet in {wallet} and select a separate test
							account. We’ll take you back to the wallet picker when the network
							changes.
						</p>
					) : mode === "connect" ? (
						<p>
							To play, open Varial and choose{" "}
							<strong>Settings → Network → Testnet</strong>. Select a separate
							test account. We’ll detect the change and take you back to Connect
							Varial.
						</p>
					) : reported && reported !== target ? (
						<>
							<h3>
								Switch to {target} in {wallet}
							</h3>
							<p>
								{!provider && (
									<>
										Open the Varial extension and choose{" "}
										<strong>Settings → Network → {target}</strong>.{" "}
									</>
								)}
								This window will close when {wallet} confirms the network.
							</p>
						</>
					) : (
						<h3>
							Checking {target} in {wallet}…
						</h3>
					)}
					{target === "Mainnet" && (
						<p>
							Mainnet is a read-only map preview. No wallet access or
							transactions are requested.
						</p>
					)}
				</>
			) : (
				<>
					<p>
						{mode === "visitor"
							? "Choose a map to explore. No wallet connection is needed."
							: `Choose a Stellar network. If ${wallet} is on another network, you’ll need to switch it in your wallet.`}
					</p>
					{(["Testnet", "Mainnet"] as const).map((name) => (
						<button
							type="button"
							className="network-option"
							key={name}
							aria-label={name}
							aria-current={active === name ? "true" : undefined}
							onClick={() =>
								mode === "visitor" ? onSelect(name) : select({ name })
							}
						>
							<span className="network-symbol" data-network={name}>
								<Icon name={name === "Testnet" ? "orbit" : "lock"} size={20} />
							</span>
							<span className="network-title">
								{name}
								<small>
									{name === "Testnet"
										? "Test accounts only"
										: "Read-only map preview"}
								</small>
							</span>
							{active === name ? (
								<Icon name="check" />
							) : (
								<Icon name="chevron" />
							)}
						</button>
					))}
					{mode === "connected" && (
						<p>
							Switching networks ends your Testnet session. Your progress stays
							on Testnet.
						</p>
					)}
				</>
			)}
			{mode !== "visitor" &&
				(reported === "Missing" || reported === "Unavailable" ? (
					<ErrorAlert
						problem={{
							title: "Wallet unavailable",
							detail: messages[reported],
						}}
					/>
				) : (
					<div className="note network-report" role="status">
						<Icon name="wallet" />
						{reported ? messages[reported] : `Checking ${wallet}…`}
					</div>
				))}
			{target && (
				<>
					<div className="row">
						<button
							type="button"
							onClick={() =>
								mode === "connect" ? props.onCancel() : select(null)
							}
						>
							{mode === "connect" ? "Cancel" : "Back"}
						</button>
						<button
							type="button"
							className="primary"
							onClick={() => {
								report(null);
								select({ name: target });
							}}
						>
							<Icon name="refresh" />
							Check again
						</button>
					</div>
					{target !== active && (
						<button type="button" onClick={() => onSelect(target)}>
							View {target} without connecting
						</button>
					)}
				</>
			)}
		</>
	);
}
