import { useEffect, useState } from "react";
import { Icon } from "./Art.tsx";
import type { WalletProvider } from "./wallet.ts";
import type { discoverWallets } from "./walletKit.ts";

type Wallets = Awaited<ReturnType<typeof discoverWallets>>;

export function WalletKitPicker({
	choose,
	back,
	disabled,
}: {
	choose: (provider: WalletProvider) => void;
	back: () => void;
	disabled: boolean;
}) {
	const [attempt, retry] = useState(0);
	const [wallets, setWallets] = useState<Wallets | null>();
	useEffect(() => {
		let cancelled = false;
		void import("./walletKit.ts")
			.then((sdk) => sdk.discoverWallets())
			.then((options) => {
				if (!cancelled) setWallets(options);
			})
			.catch(() => {
				if (!cancelled) setWallets(null);
			});
		return () => {
			cancelled = true;
		};
	}, [attempt]);
	return (
		<>
			<p>
				Choose a wallet with a separate Stellar Testnet account. Only the wallet
				you select will be asked for access.
			</p>
			{wallets === undefined ? (
				<p role="status">Checking for wallets…</p>
			) : wallets === null ? (
				<p role="alert">
					Couldn’t load the wallet picker. Check your connection and try again.
				</p>
			) : (
				<>
					{!wallets.some((wallet) => wallet.isAvailable) && (
						<p className="note" role="status">
							No supported wallets detected. Enable a wallet in this browser or
							open the game in its in-app browser.
						</p>
					)}
					{wallets.map((wallet) => (
						<button
							key={wallet.id}
							type="button"
							className="network-option"
							disabled={disabled || !wallet.isAvailable}
							onClick={() => choose(wallet.select())}
						>
							<Icon name="wallet" />
							<span className="network-title">{wallet.name}</span>
							{wallet.isAvailable ? (
								<Icon name="chevron" />
							) : (
								<small>Not detected</small>
							)}
						</button>
					))}
				</>
			)}
			<div className="row">
				<button type="button" onClick={back}>
					Back
				</button>
				<button
					type="button"
					disabled={wallets === undefined}
					onClick={() => {
						setWallets(undefined);
						retry((value) => value + 1);
					}}
				>
					<Icon name="refresh" /> Check again
				</button>
			</div>
		</>
	);
}
