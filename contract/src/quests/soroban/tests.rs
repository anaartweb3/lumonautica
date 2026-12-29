use super::*;
use crate::{Game, GameClient};
use soroban_sdk::{
    Bytes, contract, contractimpl,
    testutils::{Address as _, Ledger},
    vec,
};

#[contract]
struct Sample;
#[contractimpl]
impl Sample {}

// Public signatures only. The same test vectors are verified by the TypeScript SDK.
const VECTORS: &str = include_str!("../../../../tests/fixtures/soroban-vectors.txt");
fn address(e: &Env, i: usize) -> Address {
    Address::from_str(e, VECTORS.lines().nth(i).unwrap())
}
fn vector(e: &Env, id: u32) -> (Proof, BytesN<64>) {
    let line = VECTORS.lines().nth((id - DEPLOY + 4) as usize).unwrap();
    let signature = BytesN::from_array(
        e,
        &core::array::from_fn(|i| u8::from_str_radix(&line[2 * i..2 * i + 2], 16).unwrap()),
    );
    (
        Proof {
            tx: BytesN::from_array(e, &[id as u8; 32]),
            target: if id == CALL {
                Address::from_str(e, blend::POOL)
            } else {
                address(e, 3)
            },
            salt: BytesN::from_array(e, &[0; 32]),
            ledger: id,
            issued: 20,
            expires: 140,
            at: 100 + u64::from(id),
        },
        signature,
    )
}
fn setup(e: &Env) -> GameClient<'_> {
    e.ledger().set_network_id(
        e.crypto()
            .sha256(&Bytes::from_slice(e, b"Test SDF Network ; September 2015"))
            .to_array(),
    );
    e.ledger().set_sequence_number(10);
    e.ledger().set_timestamp(100);
    let admin = address(e, 1);
    let game = address(e, 0);
    e.register_at(&game, Game, (&admin, &admin, e.ledger().network_id()));
    let c = GameClient::new(e, &game);
    let key = Some(address(e, 2));
    assert!(c.try_set_verifier(&0, &key).is_err());
    e.mock_all_auths();
    c.register(&admin, &String::from_str(e, "Pilot"));
    assert!(!c.proof_context(&admin).active);
    assert!(c.try_set_verifier(&0, &Some(admin)).is_err());
    assert!(c.try_set_verifier(&0, &Some(Address::generate(e))).is_err());
    c.set_verifier(&0, &key);
    assert!(c.try_set_verifier(&0, &None).is_err());
    e.ledger().set_sequence_number(20);
    e.ledger().set_timestamp(120);
    c
}
fn stats(e: &Env, a: &Address, energy: u32) {
    e.as_contract(&address(e, 0), || {
        let mut p = players::read(e, a);
        p.xp = 300;
        p.energy = energy;
        put(e, &Key::Player(a.clone()), &p);
    });
}
#[test]
fn signed_deployment_and_later_upgrade_are_atomic_and_once_only() {
    let e = Env::default();
    let c = setup(&e);
    let a = address(&e, 1);
    let (p, s) = vector(&e, DEPLOY);
    let (u, t) = vector(&e, UPGRADE);
    assert!(c.try_claim_xp(&a, &DEPLOY).is_err());
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    stats(&e, &a, 100);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    e.register_at(&p.target, Sample, ());
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err()); // Wrong planet
    assert!(c.proof_context(&a).deployed.is_none());
    c.travel(&a, &vec![&e, 0, HOME]);
    assert!(c.try_claim_soroban(&a, &UPGRADE, &u, &t).is_err());
    stats(&e, &a, 9);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    assert!(c.proof_context(&a).deployed.is_none());
    stats(&e, &a, 25);
    c.claim_soroban(&a, &DEPLOY, &p, &s);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    assert_eq!(c.proof_context(&a).deployed, Some(p.target));
    c.claim_soroban(&a, &UPGRADE, &u, &t);
    assert!(c.try_claim_soroban(&a, &UPGRADE, &u, &t).is_err());
    let status = c.status(&a).unwrap();
    assert_eq!(
        (status.player.energy, status.player.xp, status.claimed.len()),
        (0, 550, 2)
    );
}
#[test]
fn receipts_bind_signer_epoch_player_transaction_and_expiry() {
    let e = Env::default();
    let c = setup(&e);
    let a = address(&e, 1);
    let (p, s) = vector(&e, DEPLOY);
    e.register_at(&p.target, Sample, ());
    let other = Address::from_str(
        &e,
        "GAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEARIHQ",
    );
    c.register(&other, &String::from_str(&e, "Other"));
    for who in [&a, &other] {
        stats(&e, who, 100);
        c.travel(who, &vec![&e, 0, HOME]);
    }
    assert!(c.try_claim_soroban(&other, &DEPLOY, &p, &s).is_err());
    let mut edited = p.clone();
    edited.tx = BytesN::from_array(&e, &[3; 32]);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &edited, &s).is_err());
    assert!(c.try_claim_soroban(&a, &CALL, &p, &s).is_err());
    let (b, sig) = vector(&e, CALL);
    e.register_at(&b.target, Sample, ());
    assert!(c.try_claim_soroban(&a, &CALL, &b, &sig).is_err()); // Not the pinned binary
    e.ledger().set_sequence_number(140);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    e.ledger().set_sequence_number(21);
    let rotated = Address::from_str(
        &e,
        "GAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSH7S",
    );
    c.set_verifier(&1, &Some(rotated));
    c.set_verifier(&2, &Some(address(&e, 2)));
    assert_eq!(c.proof_context(&a).verifier.since, 10);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    c.set_verifier(&3, &None);
    assert!(!c.proof_context(&a).active);
    assert!(c.try_claim_soroban(&a, &DEPLOY, &p, &s).is_err());
    c.set_verifier(&4, &Some(address(&e, 2)));
    assert_eq!(c.proof_context(&a).verifier.since, 21);
    assert_eq!(c.status(&a).unwrap().claimed.len(), 0);
}

#[test]
fn external_receipts_cannot_be_enabled_outside_testnet() {
    let e = Env::default();
    let admin = Address::generate(&e);
    let id = e.register(Game, (&admin, &admin, e.ledger().network_id()));
    e.mock_all_auths();
    let c = GameClient::new(&e, &id);
    assert_eq!(
        c.try_set_verifier(&0, &Some(address(&e, 2))),
        Err(Ok(Error::Network.into()))
    );
    assert!(!c.proof_context(&admin).active);
    assert!(
        c.atlas()
            .quests
            .iter()
            .all(|q| !IDS.contains(&q.id) && !DEX_IDS.contains(&q.id))
    );
}

#[test]
fn exchange_receipts_require_the_right_planet_and_count_toward_milestones() {
    let e = Env::default();
    let c = setup(&e);
    let a = address(&e, 1);
    let vectors = include_str!("../../../../tests/fixtures/dex-vectors.txt");
    let signer = Address::from_str(&e, vectors.lines().next().unwrap());
    c.set_verifier(&1, &Some(signer));
    e.ledger().set_sequence_number(30);
    e.ledger().set_timestamp(140);
    let quests = c.atlas().quests;
    assert_eq!(quests.len(), 21);
    assert_eq!(quests.iter().map(|q| q.xp).sum::<u32>(), 1800);
    for (i, id) in DEX_IDS.into_iter().enumerate() {
        let line = vectors.lines().nth(i + 1).unwrap();
        let sig = BytesN::from_array(
            &e,
            &core::array::from_fn(|j| u8::from_str_radix(&line[2 * j..2 * j + 2], 16).unwrap()),
        );
        let target = if i < 2 {
            SOROSWAP_ROUTER
        } else {
            AQUARIUS_POOL
        };
        let p = Proof {
            target: Address::from_str(&e, target),
            tx: BytesN::from_array(&e, &[id as u8; 32]),
            salt: BytesN::from_array(&e, &[0; 32]),
            ledger: id,
            issued: 30,
            expires: 150,
            at: 100 + u64::from(id),
        };
        let q = quests.iter().find(|q| q.id == id).unwrap();
        let difficulty = 1 + (i % 2) as u32;
        assert_eq!(
            (q.home, q.min_level, q.xp, q.energy),
            (
                if i < 2 { 1 } else { 3 },
                difficulty,
                50 * difficulty,
                5 * difficulty
            )
        );
        assert!(c.try_claim_xp(&a, &id).is_err());
        if i == 0 || i == 2 {
            assert_eq!(
                c.try_claim_soroban(&a, &id, &p, &sig),
                Err(Ok(Error::ClaimPlanet.into()))
            );
            let route = if i == 0 {
                vec![&e, 0, 1]
            } else {
                vec![&e, 1, 0, 3]
            };
            c.travel(&a, &route);
        }
        if i == 1 {
            assert_eq!(
                c.try_claim_soroban(&a, &id, &p, &sig),
                Err(Ok(Error::Level.into()))
            );
            stats(&e, &a, 9);
            assert!(c.try_claim_soroban(&a, &id, &p, &sig).is_err());
            stats(&e, &a, 90);
        }
        let mut wrong = p.clone();
        wrong.target = address(&e, 3);
        assert!(c.try_claim_soroban(&a, &id, &wrong, &sig).is_err());
        c.claim_soroban(&a, &id, &p, &sig);
        assert_eq!(
            c.try_claim_soroban(&a, &id, &p, &sig),
            Err(Ok(Error::Claimed.into()))
        );
    }
    let status = c.status(&a).unwrap();
    assert_eq!(
        (status.player.xp, status.player.energy, status.claimed.len()),
        (550, 55, 4)
    );
    assert_eq!(
        status
            .earned
            .iter()
            .find(|q| q.rule.id == 4)
            .unwrap()
            .evidence,
        1 << 1
    );
    c.travel(&a, &vec![&e, 3, 0]);
    c.claim_xp(&a, &4);
    assert!(c.try_claim_xp(&a, &4).is_err());
    c.claim_xp(&a, &5);
    e.as_contract(&address(&e, 0), || {
        assert_eq!(crate::quests::counts(&e, &a).medium, 3)
    });
    c.set_verifier(&2, &None);
    assert_eq!(c.atlas().quests.len(), 14);
    assert_eq!(c.status(&a).unwrap().claimed.len(), 6);
}

#[test]
fn a_used_transaction_is_rejected_even_without_a_prior_personal_claim() {
    let e = Env::default();
    let c = setup(&e);
    let a = address(&e, 1);
    stats(&e, &a, 100);
    c.travel(&a, &vec![&e, 0, HOME]);
    let (p, s) = vector(&e, DEPLOY);
    e.register_at(&p.target, Sample, ());
    e.as_contract(&address(&e, 0), || {
        put(
            &e,
            &Key::Evidence(p.tx.clone()),
            &(Address::generate(&e), CALL),
        );
    });
    assert_eq!(
        c.try_claim_soroban(&a, &DEPLOY, &p, &s),
        Err(Ok(Error::EvidenceUsed.into()))
    );
    assert!(c.proof_context(&a).deployed.is_none());
    assert_eq!(c.status(&a).unwrap().player.energy, 95);
}
