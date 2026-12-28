import { Networks, StrKey } from "@stellar/stellar-sdk";

// Only used by the in-memory browser test. No private key or signing API.
const address = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(1));
export default {
	async requestAccess() {
		document.body.dataset.fixtureAccess = "requested";
		return { address };
	},
	async getAddress() {
		return { address: document.body.dataset.fixtureAccess ? address : "" };
	},
	async disconnect() {
		delete document.body.dataset.fixtureAccess;
		return {};
	},
	async isConnected() {
		document.body.dataset.fixtureChecked = "yes";
		return { isConnected: true };
	},
	async getNetwork() {
		document.body.dataset.fixtureChecked = "yes";
		const mainnet = document.body.dataset.fixtureNetwork === "Mainnet";
		return {
			network: mainnet ? "PUBLIC" : "TESTNET",
			networkPassphrase: mainnet ? Networks.PUBLIC : Networks.TESTNET,
		};
	},
};
