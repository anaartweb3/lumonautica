import { StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { addr, u32 } from "./chain.ts";

// This is the contract's Proof map, with opaque bytes transported as lower-case hex.
export type Proof = {
	at: number;
	expires: number;
	issued: number;
	ledger: number;
	salt: string;
	target: string;
	tx: string;
};
export type Receipt = { proof: Proof; signature: string };

export function bytes(value: string, length: number) {
	if (
		typeof value !== "string" ||
		value.length !== length * 2 ||
		!/^[a-f0-9]+$/.test(value)
	)
		throw Error("Invalid receipt bytes");
	return nativeToScVal(
		Uint8Array.from(value.match(/../g) ?? [], (pair) =>
			Number.parseInt(pair, 16),
		),
	);
}

export function proofValue(p: Proof) {
	if (
		!StrKey.isValidContract(p.target) ||
		![p.ledger, p.issued, p.expires, p.at].every(
			(n) => Number.isSafeInteger(n) && n > 0,
		) ||
		p.ledger > p.issued ||
		p.expires <= p.issued ||
		p.expires - p.issued > 120 ||
		p.expires > 0xffffffff
	)
		throw Error("Invalid receipt");
	const fields = {
		at: nativeToScVal(BigInt(p.at), { type: "u64" }),
		expires: u32(p.expires),
		issued: u32(p.issued),
		ledger: u32(p.ledger),
		salt: bytes(p.salt, 32),
		target: addr(p.target),
		tx: bytes(p.tx, 32),
	};
	return xdr.ScVal.scvMap(
		Object.entries(fields).map(
			([name, val]) =>
				new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val }),
		),
	);
}
