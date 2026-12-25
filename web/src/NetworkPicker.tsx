import { useEffect, useEffectEvent, useState } from "react";
import type { NetworkName, WalletNetwork } from "./wallet.ts";
import { Icon } from "./Art.tsx";
import { ErrorAlert } from "./Feedback.tsx";

type Props = {
	active: NetworkName;
	connected: boolean;
	onSelect: (target: NetworkName) => void;
};

const messages: Record<WalletNetwork, string> = {
	Testnet: "Varial is on Testnet",
	Mainnet: "Varial is on Mainnet",
	Other: "Varial is on a different network",
	Missing:
		"Varial was not detected. Open this site in a desktop browser with Varial installed.",
	Unavailable:
		"Couldn’t read Varial’s network. Unlock the extension and check again.",
};

export function NetworkPicker({ active, connected, onSelect }: Props) {
	const [request, select] = useState<{ name: NetworkName } | null>(null);
	const target = request?.name;
	const [reported, report] = useState<WalletNetwork | null>(null);
	const verified = useEffectEvent(onSelect);
	useEffect(() => {
		const target = request?.name;
		let closed = false,
			checking = false;
		async function check() {
			if (checking || document.hidden || closed) return;
			checking = true;
			let timeout: ReturnType<typeof setTimeout> | undefined;
			try {
				const result = await Promise.race([
					import("./wallet.ts").then((sdk) => sdk.walletNetwork()),
					new Promise<WalletNetwork>((resolve) => {
						timeout = setTimeout(() => resolve("Unavailable"), 5000);
					}),
				]);
				if (closed) return;
				report(result);
				if (target && result === target) verified(target);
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
	}, [request]);
	return (
		<>
			{target ? (
				<>
					{reported && reported !== target ? (
						<>
							<h3>Switch to {target} in Varial</h3>
							<p>
								Open the Varial extension and choose{" "}
								<strong>Settings → Network → {target}</strong>. This window will
								close when Varial confirms the network.
							</p>
						</>
					) : (
						<h3>Checking {target} in Varial…</h3>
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
						Choose a Stellar network. If Varial is on another network, you’ll
						need to switch it in the extension.
					</p>
					{(["Testnet", "Mainnet"] as const).map((name) => (
						<button
							type="button"
							className="network-option"
							key={name}
							aria-label={name}
							aria-current={active === name ? "true" : undefined}
							onClick={() => select({ name })}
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
					{connected && (
						<p>
							Switching networks ends your Testnet session. Your progress stays
							on Testnet.
						</p>
					)}
				</>
			)}
			{reported === "Missing" || reported === "Unavailable" ? (
				<ErrorAlert
					problem={{ title: "Wallet unavailable", detail: messages[reported] }}
				/>
			) : (
				<div className="note network-report" role="status">
					<Icon name="wallet" />
					{reported ? messages[reported] : "Checking Varial…"}
				</div>
			)}
			{target && (
				<>
					<div className="row">
						<button type="button" onClick={() => select(null)}>
							Back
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
