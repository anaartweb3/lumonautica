//! Testnet only. The attestor signs transaction facts, never amounts or rewards.
use super::{Award, Objective, Quest, blend};
use crate::{galaxy, players, state::*};
use soroban_sdk::{
    Address, BytesN, Env, Executable, String, Symbol, address_payload::AddressPayload,
    assert_with_error, contracttype, panic_with_error, xdr::ToXdr,
};

const HOME: u32 = 6;
const DEPLOY: u32 = 16;
const CALL: u32 = 17;
const UPGRADE: u32 = 18;
const SW01: u32 = 19;
const SW02: u32 = 20;
const A01: u32 = 21;
const A02: u32 = 22;
pub const DEX_IDS: [u32; 4] = [SW01, SW02, A01, A02];
const SOROSWAP_ROUTER: &str = "CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD";
const AQUARIUS_POOL: &str = "CBXVVJ5BOTUVRPXUY54LXFILWC4ZTJWRP2GIVHBMOEAOPHSLGHBG3NNP";
#[cfg(test)]
mod tests;
pub const IDS: [u32; 3] = [DEPLOY, CALL, UPGRADE];

#[contracttype]
#[derive(Clone, Default)]
pub struct Verifier {
    pub key: Option<Address>,
    pub epoch: u32,
    pub since: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct ProofContext {
    pub active: bool,
    pub verifier: Verifier,
    pub release: u32,
    pub ledger: u32,
    pub registered: Option<u64>,
    pub deployed: Option<Address>,
    pub deployed_at: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub tx: BytesN<32>,
    pub target: Address,
    pub salt: BytesN<32>,
    pub ledger: u32,
    pub at: u64,
    pub issued: u32,
    pub expires: u32,
}

fn policy(e: &Env) -> Verifier {
    e.storage()
        .instance()
        .get(&Key::Verifier)
        .unwrap_or_default()
}

fn separate(s: &Settings, key: &Address) -> bool {
    key != &s.admin && key != &s.recipient && s.successor.as_ref() != Some(key)
}

pub fn enabled(e: &Env) -> bool {
    blend::testnet(e)
        && policy(e).key.is_some_and(|k| separate(&settings(e), &k))
        && get::<galaxy::Planet>(e, &Key::Planet(HOME)).is_some_and(|p| p.active)
}

pub fn configure(e: &Env, s: &Settings, expected: u32, key: Option<Address>) {
    assert_with_error!(e, blend::testnet(e), Error::Network);
    let old = policy(e);
    assert_with_error!(e, expected == old.epoch && key != old.key, Error::Version);
    if let Some(k) = &key {
        assert_with_error!(
            e,
            separate(s, k)
                && matches!(
                    k.to_payload(),
                    Some(AddressPayload::AccountIdPublicKeyEd25519(_))
                ),
            Error::Config
        );
    }
    let next = Verifier {
        key,
        epoch: old
            .epoch
            .checked_add(1)
            .unwrap_or_else(|| panic_with_error!(e, Error::Overflow)),
        since: if old.key.is_none() {
            e.ledger().sequence()
        } else {
            old.since
        },
    };
    e.storage().instance().set(&Key::Verifier, &next);
    event(e, "verifier", (old, next));
}

pub fn context(e: &Env, a: &Address) -> ProofContext {
    let deployed: Option<(Address, u32)> = get(e, &Key::Deployment(a.clone()));
    ProofContext {
        active: enabled(e),
        verifier: policy(e),
        ledger: e.ledger().sequence(),
        release: settings(e).release,
        registered: get(e, &Key::Visit(a.clone(), 0)),
        deployed_at: deployed.as_ref().map_or(0, |d| d.1),
        deployed: deployed.map(|d| d.0),
    }
}

pub fn rule(e: &Env, id: u32) -> Quest {
    let home = match id {
        SW01 | SW02 => 1,
        A01 | A02 => 3,
        _ => HOME,
    };
    let (name, description, objective, min_level, difficulty) = match id {
        SW01 => (
            "First swap",
            "Swap test XLM for Blend test USDC on Soroswap.",
            Objective::Swap,
            1,
            1,
        ),
        SW02 => (
            "Liquidity provider",
            "Add test XLM and Blend test USDC to the Soroswap pool and receive new pool shares.",
            Objective::Liquidity,
            2,
            2,
        ),
        A01 => (
            "Aquarius trader",
            "Swap test XLM for Blend test USDC in the Aquarius pool.",
            Objective::Swap,
            1,
            1,
        ),
        A02 => (
            "Ocean of liquidity",
            "Add test XLM and Blend test USDC to the Aquarius pool and receive new pool shares.",
            Objective::Liquidity,
            2,
            2,
        ),
        DEPLOY => (
            "First Deployment",
            "Deploy a Wasm contract directly from your Testnet wallet. Uploading code alone does not count.",
            Objective::Deployment,
            2,
            2,
        ),
        CALL => (
            "Contract Explorer",
            "Make a direct Blend v2.1 Testnet transaction, such as supplying test XLM.",
            Objective::Invocation,
            1,
            1,
        ),
        UPGRADE => (
            "Contract Architect",
            "Claim S01 and upgrade that same contract to different Wasm using the same wallet.",
            Objective::Upgrade,
            3,
            3,
        ),
        _ => panic_with_error!(e, Error::Unavailable),
    };
    Quest {
        id,
        home,
        active: galaxy::planet(e, home).active,
        version: 1,
        name: String::from_str(e, name),
        description: String::from_str(e, description),
        objective,
        min_level,
        difficulty,
        xp: difficulty * 50,
        energy: difficulty * 5,
    }
}

pub fn verify(e: &Env, a: &Address, id: u32, proof: Proof, signature: BytesN<64>) -> Award {
    let q = rule(e, id);
    let ctx = context(e, a);
    assert_with_error!(e, ctx.active && q.active, Error::Unavailable);
    let auth = ctx.verifier.key.unwrap();
    let Some(AddressPayload::AccountIdPublicKeyEd25519(key)) = auth.to_payload() else {
        panic_with_error!(e, Error::Config)
    };
    assert_with_error!(
        e,
        !e.storage().persistent().has(&Key::Claim(a.clone(), id)),
        Error::Claimed
    );
    assert_with_error!(
        e,
        players::level(players::read(e, a).xp) >= q.min_level,
        Error::Level
    );
    let now = e.ledger().timestamp();
    let used = Key::Evidence(proof.tx.clone());
    assert_with_error!(e, !e.storage().persistent().has(&used), Error::EvidenceUsed);
    assert_with_error!(
        e,
        matches!(
            a.to_payload(),
            Some(AddressPayload::AccountIdPublicKeyEd25519(_))
        ) && matches!(
            proof.target.to_payload(),
            Some(AddressPayload::ContractIdHash(_))
        ) && proof.target != e.current_contract_address()
            && ctx.registered.is_some_and(|t| t < proof.at)
            && proof.at <= now
            && ctx.verifier.since < proof.ledger
            && proof.ledger <= proof.issued
            && proof.issued <= ctx.ledger
            && ctx.ledger < proof.expires
            && proof.expires - proof.issued <= 120,
        Error::Receipt
    );
    // Canonical SCVal XDR. The public verifier key is not a wallet authorization.
    let message = (
        Symbol::new(e, "lumo_sorb_v1"),
        e.ledger().network_id(),
        e.current_contract_address(),
        ctx.release,
        ctx.verifier.epoch,
        a,
        id,
        q.version,
        &proof,
    )
        .to_xdr(e);
    e.crypto().ed25519_verify(&key, &message, &signature);
    match id {
        SW01 | SW02 | A01 | A02 => {
            // The verifier attests the exact call, asset transfers and outcome.
            // Claims never move funds or call the exchange.
            let target = if matches!(id, SW01 | SW02) {
                SOROSWAP_ROUTER
            } else {
                AQUARIUS_POOL
            };
            assert_with_error!(
                e,
                proof.target == Address::from_str(e, target)
                    && proof.salt == BytesN::from_array(e, &[0; 32]),
                Error::Receipt
            );
        }
        DEPLOY => {
            let derived = e
                .deployer()
                .with_address(a.clone(), proof.salt.clone())
                .deployed_address();
            assert_with_error!(
                e,
                derived == proof.target
                    && matches!(derived.executable(), Some(Executable::Wasm(_))),
                Error::Receipt
            );
            put(
                e,
                &Key::Deployment(a.clone()),
                &(proof.target.clone(), proof.ledger),
            );
        }
        CALL => assert_with_error!(
            e,
            proof.target == Address::from_str(e, blend::POOL)
                && blend::pinned_pool(e, &proof.target),
            Error::Receipt
        ),
        UPGRADE => assert_with_error!(
            e,
            ctx.deployed
                .is_some_and(|d| d == proof.target && ctx.deployed_at < proof.ledger)
                && e.storage().persistent().has(&Key::Claim(a.clone(), DEPLOY)),
            Error::Receipt
        ),
        _ => panic_with_error!(e, Error::Unavailable),
    }
    put(e, &used, &(a, id));
    event(
        e,
        "evidence",
        (
            a,
            id,
            proof.tx,
            proof.target,
            proof.ledger,
            ctx.verifier.epoch,
        ),
    );
    Award {
        rule: q,
        evidence: proof.ledger,
        at: now,
    }
}
