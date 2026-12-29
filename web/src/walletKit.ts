import {
	Kit,
	ModuleType,
	Networks,
	createMemoryStorage,
	type ModuleInterface,
} from "@stellar-wallets-kit/core";
import type { WalletProvider } from "./wallet.ts";

type Reply<T> = Promise<T & { error?: unknown }>;
type Provider = {
	requestAccess(): Reply<{ address?: string }>;
	getAddress(): Reply<{ address: string }>;
	getNetwork(): Reply<{ network: string; networkPassphrase: string }>;
	signTransaction(
		xdr: string,
		options: { address: string; networkPassphrase: string },
	): Reply<{
		signedTxXdr?: string;
		signedXDR?: string;
		signerAddress?: string;
	}>;
	disconnect?(): Promise<void>;
};
type Injected = {
	scopuly?: Provider & { isScopuly: boolean; platform: string };
	noir?: { stellar?: Provider & { isNoir: boolean } };
	cactuslink_stellar?: Provider;
	stellar?: { provider?: string };
	dcentStellarProvider?: Provider;
};

// Only enable adapters that can read the active account and network silently.
// Bind each session to the provider seen at discovery, even if an injection changes.
function walletModule(
	productId: string,
	productName: string,
	productUrl: string,
	lookup: () => Provider | undefined,
): ModuleInterface {
	const injected = lookup();
	function available() {
		return (
			!!injected &&
			lookup() === injected &&
			typeof injected.getAddress === "function" &&
			typeof injected.getNetwork === "function" &&
			typeof injected.requestAccess === "function" &&
			typeof injected.signTransaction === "function"
		);
	}
	function provider() {
		if (!injected || !available()) throw Error("Wallet unavailable");
		return injected;
	}
	return {
		productId,
		productName,
		productUrl,
		productIcon: "",
		moduleType: ModuleType.HOT_WALLET,
		isAvailable: async () => available(),
		async getAddress(options) {
			if (!options?.skipRequestAccess) {
				const result = await provider().requestAccess();
				if (!result || result.error) throw Error("Access denied");
				if (result.address) return { address: result.address };
			}
			const { address, error } = await provider().getAddress();
			if (error || !address) throw Error("Account unavailable");
			return { address };
		},
		async getNetwork() {
			const { network, networkPassphrase, error } =
				await provider().getNetwork();
			if (error || !networkPassphrase) throw Error("Network unavailable");
			return { network, networkPassphrase };
		},
		async signTransaction(xdr, options) {
			if (!options?.address || options.networkPassphrase !== Networks.TESTNET)
				throw Error("Expected a Testnet account");
			const result = await provider().signTransaction(xdr, {
				address: options.address,
				networkPassphrase: Networks.TESTNET,
			});
			const signedTxXdr = result.signedTxXdr || result.signedXDR;
			if (result.error || !signedTxXdr) throw Error("Signature rejected");
			return { signedTxXdr, signerAddress: result.signerAddress };
		},
		async signAuthEntry() {
			throw Error("Unsupported");
		},
		async signMessage() {
			throw Error("Unsupported");
		},
		async disconnect() {
			try {
				await provider().disconnect?.();
			} catch {
				// The local session still ends if the extension is gone or locked.
			}
		},
	};
}

export async function discoverWallets(browser: Injected = window as Injected) {
	const modules = [
		walletModule("scopuly", "Scopuly", "https://extension.scopuly.com/", () => {
			const wallet = browser.scopuly;
			return wallet?.isScopuly === true &&
				["mobile", "extension"].includes(wallet.platform)
				? wallet
				: undefined;
		}),
		walletModule(
			"noir",
			"Noir",
			"https://chromewebstore.google.com/detail/noir/gikfhchijjljpbhokmdmaadgmpbchmjl",
			() =>
				browser.noir?.stellar?.isNoir === true
					? browser.noir.stellar
					: undefined,
		),
		walletModule(
			"cactuslink",
			"Cactus Link",
			"https://www.mycactus.com",
			() => browser.cactuslink_stellar,
		),
		walletModule("dcent", "D'CENT Wallet", "https://dcentwallet.com", () =>
			browser.stellar?.provider === "dcent"
				? browser.dcentStellarProvider
				: undefined,
		),
	];
	const discovery = new Kit({
		modules,
		network: Networks.TESTNET,
		storage: createMemoryStorage(),
		persistSession: false,
	});
	const wallets = await discovery.refreshSupportedWallets();
	await discovery.dispose();
	return wallets
		.sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable))
		.map(({ id, name, isAvailable }) => ({
			id,
			name,
			isAvailable,
			select(): WalletProvider {
				if (!isAvailable) throw Error("Wallet unavailable");
				// A later selection must never redirect an earlier signing prompt.
				const kit = new Kit({
					modules: modules.filter((module) => module.productId === id),
					selectedWalletId: id,
					network: Networks.TESTNET,
					storage: createMemoryStorage(),
					persistSession: false,
				});
				return {
					name,
					isConnected: async () => ({
						isConnected: await kit.selectedModule.isAvailable(),
					}),
					requestAccess: () => kit.fetchAddress(),
					// Kit.getAddress() can return its cache. Always re-read the wallet.
					getAddress: async () =>
						kit.selectedModule.getAddress({ skipRequestAccess: true }),
					getNetwork: async () => kit.getNetwork(),
					signTransaction: async (xdr, options) =>
						kit.signTransaction(xdr, options),
					disconnect: () => kit.disconnect(),
				};
			},
		}));
}
