//! Offline interoperability test with the reviewed Blend bytecode. No RPC, keys or payments.
use lumonautica::GameClient;
#[path = "checks/soroban.rs"]
mod soroban;
use soroban_sdk::{
    Address, Bytes, Env, Map, String, Symbol, bytesn, contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger},
    vec, xdr,
};

#[contract]
struct Fixture;
#[contractimpl]
impl Fixture {}

#[contracttype]
enum DataKey {
    Positions(Address),
    Contracts(Address),
}

#[contracttype]
struct Positions {
    supply: Map<u32, i128>,
    collateral: Map<u32, i128>,
    liabilities: Map<u32, i128>,
}

fn main() {
    let e = Env::default();
    e.ledger().set_network_id(
        e.crypto()
            .sha256(&Bytes::from_slice(&e, b"Test SDF Network ; September 2015"))
            .to_array(),
    );
    let pool = Address::from_str(
        &e,
        "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q",
    );
    let factory = Address::from_str(
        &e,
        "CBZXXYZKUENGUY3BZMA57Z4IZSV2DFT32NDXIHCGCG76677HPWSJ73PS",
    );
    let native = Address::from_str(
        &e,
        "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    );
    let player_id = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
    let weth = Address::from_str(
        &e,
        "CAZAQB3D7KSLSNOSQKYD2V4JP5V2Y3B4RDJZRLBFCCIXDCTE3WHSY3UE",
    );
    let wbtc = Address::from_str(
        &e,
        "CAP5AMC2OHNVREO66DFIN6DHJMPOBAJ2KCDDIMFBR7WWJH5RZBFM3UEI",
    );
    let usdc = Address::from_str(
        &e,
        "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU",
    );
    let player = Address::from_str(&e, player_id);
    // Seed only the public data used by is_pool, get_reserve_list and get_positions.
    // The second host runs the actual Wasm for all three contracts.
    e.register_at(&factory, Fixture, ());
    e.register_at(&pool, Fixture, ());
    e.as_contract(&factory, || {
        e.storage()
            .persistent()
            .set(&DataKey::Contracts(pool.clone()), &true);
    });
    e.as_contract(&pool, || {
        e.storage().persistent().set(
            &Symbol::new(&e, "ResList"),
            &vec![&e, native, weth, wbtc, usdc],
        );
        e.storage().persistent().set(
            &DataKey::Positions(player),
            &Positions {
                collateral: Map::from_array(&e, [(0, 1)]),
                liabilities: Map::new(&e),
                supply: Map::from_array(&e, [(1, 1), (3, 1)]),
            },
        );
    });
    let deployments = [
        (
            pool,
            "target/blend-fixture/pool.wasm",
            bytesn!(
                &e,
                0xa41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e
            ),
        ),
        (
            factory,
            "target/blend-fixture/factory.wasm",
            bytesn!(
                &e,
                0x31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9
            ),
        ),
    ]
    .map(|(address, path, expected)| {
        let code = Bytes::from_slice(
            &e,
            &std::fs::read(path).expect("Download pinned Blend fixtures first"),
        );
        assert_eq!(e.crypto().sha256(&code).to_array(), expected.to_array());
        let hash = e.deployer().upload_contract_wasm(code);
        (xdr::ScAddress::from(&address), xdr::Hash(hash.to_array()))
    });
    let mut snapshot = e.to_ledger_snapshot();
    for (sc_address, hash) in deployments {
        for (_, (entry, _)) in &mut snapshot.ledger_entries {
            if let xdr::LedgerEntryData::ContractData(data) = &mut entry.data
                && data.contract == sc_address
                && let xdr::ScVal::ContractInstance(instance) = &mut data.val
            {
                instance.executable = xdr::ContractExecutable::Wasm(hash.clone());
            }
        }
    }
    let e = Env::from_ledger_snapshot(snapshot);
    let wasm = std::fs::read("target/wasm32v1-none/release/lumonautica.wasm").unwrap();
    let admin = Address::generate(&e);
    let b01 = bytesn!(
        &e,
        0xde0b9e7fc021244c3c9c77ae7c76eeb9ae6c7d7dd96c2cee4d09101c0a8c81e0
    );
    let release2 = bytesn!(
        &e,
        0xd0e74cfd73b68a0d5bb8c8e3ea3894c3ef96f2f33d7b57ed74923630a64bb40e
    );
    let release4 = bytesn!(
        &e,
        0xf2e2038e836ea0681365d7b65255a8a0fee6da3d80ad4d8499b4aef73d53d48f
    );
    let release5 = bytesn!(
        &e,
        0xfa095764a37b4d72080c02d20a9f2cc9fcb54a439c0dbbf5b6b9dd11006bec9a
    );
    let release6 = bytesn!(
        &e,
        0xc91bcc9cefb0bf28aea988da933ec5ec734b1448d9d8076cd47275012e198151
    );
    let release7 = bytesn!(
        &e,
        0x0acba9825722b991e19bd4a023e3645ea302cd103843e3698e4347b7bd534871
    );
    let previous = std::env::args().nth(1).map(|path| {
        let bytes = std::fs::read(path).unwrap();
        let digest = e.crypto().sha256(&Bytes::from_slice(&e, &bytes)).to_array();
        assert!(
            [
                b01.to_array(),
                release2.to_array(),
                release4.to_array(),
                release5.to_array(),
                release6.to_array(),
                release7.to_array(),
            ]
            .contains(&digest)
        );
        (bytes, digest)
    });
    if let Some((old, digest)) = &previous {
        for (number, code) in [(5, release5), (6, release6), (7, release7)] {
            if *digest == code.to_array() {
                return soroban::check(&e, old, &wasm, number);
            }
        }
    }
    let from_release2 = previous
        .as_ref()
        .is_some_and(|(_, hash)| *hash == release2.to_array());
    let from_release4 = previous
        .as_ref()
        .is_some_and(|(_, hash)| *hash == release4.to_array());
    let id = e.register(
        previous
            .as_ref()
            .map_or(wasm.as_slice(), |(data, _)| data.as_slice()),
        (&admin, &admin, e.ledger().network_id()),
    );
    let c = GameClient::new(&e, &id);
    e.mock_all_auths();
    let player = Address::from_str(&e, player_id);
    let other = Address::generate(&e);
    for (who, name) in [(&player, "Scout"), (&other, "Pilot")] {
        c.register(who, &String::from_str(&e, name));
        assert!(c.try_claim_xp(who, &8).is_err());
        c.travel(who, &vec![&e, 0, 1, 2]);
    }
    assert!(c.try_claim_xp(&other, &8).is_err());
    assert!(c.try_claim_xp(&player, &4).is_err()); // Position without a Blend claim
    assert!(c.mock_auths(&[]).try_claim_xp(&player, &8).is_err());
    let mut planet = c.atlas().planets.get(2).unwrap();
    planet.active = false;
    planet.version += 1;
    c.configure_planet(&planet);
    assert!(c.try_claim_xp(&player, &8).is_err());
    planet.active = true;
    planet.version += 1;
    c.configure_planet(&planet);
    c.claim_xp(&player, &8);
    let auths = e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, player);
    assert!(auths[0].1.sub_invocations.is_empty());
    assert!(c.try_claim_xp(&player, &8).is_err());
    let st = c.status(&player).unwrap();
    assert_eq!(
        (st.player.xp, st.player.energy, st.claimed.len()),
        (50, 85, 1)
    );
    assert_eq!(st.claimed.first().unwrap().rule.id, 8);
    let pool = Address::from_str(
        &e,
        "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q",
    );
    let update = |debt: bool, withdrawn: bool| {
        e.as_contract(&pool, || {
            let key = DataKey::Positions(player.clone());
            let mut p: Positions = e.storage().persistent().get(&key).unwrap();
            if debt {
                p.liabilities.set(2, 1);
            } else {
                p.liabilities.remove(2);
            }
            if withdrawn {
                p.collateral.remove(0);
            } else {
                p.collateral.set(0, 1);
            }
            e.storage().persistent().set(&key, &p);
        })
    };
    if previous.is_some() && !from_release4 {
        if from_release2 {
            assert_eq!(c.atlas().quests.get(10).unwrap().version, 1);
            assert_eq!(c.atlas().quests.get(11).unwrap().version, 1);
            c.claim_xp(&player, &12);
            update(true, false);
            c.claim_xp(&player, &13);
            e.ledger().set_timestamp(e.ledger().timestamp() + 5);
            update(true, true);
            assert!(c.try_claim_xp(&player, &11).is_err()); // v1 blocks wBTC debt
            update(false, true);
            c.claim_xp(&player, &11);
            c.claim_xp(&player, &14);
            update(false, false);
        } else {
            assert_eq!(c.atlas().quests.len(), 8);
            assert!(c.try_claim_xp(&player, &9).is_err());
        }
        let hash = e.deployer().upload_contract_wasm(wasm.as_slice());
        c.upgrade(&1, &hash);
        assert_eq!(c.settings().schema, 2);
        assert_eq!(c.settings().release, 2);
        assert!(c.try_claim_xp(&player, &8).is_err());
        if from_release2 {
            let state = c.status(&player).unwrap();
            assert_eq!(state.player.xp, 350);
            for id in [11, 12] {
                let award = state.claimed.iter().find(|a| a.rule.id == id).unwrap();
                assert_eq!(award.rule.version, 1);
                assert!(c.try_claim_xp(&player, &id).is_err());
            }
            let retired = state.claimed.get(4).unwrap();
            assert_eq!((retired.rule.id, retired.rule.xp), (14, 100));
            assert!(c.try_claim_xp(&player, &14).is_err());
            println!("Preserved B04 v1, B05 v1 and retired B07 awards without replay");
        }
        println!("Preserved the B01 claim after a local schema 2 upgrade");
    }
    assert_eq!(c.atlas().quests.len(), if from_release4 { 13 } else { 14 });
    assert_eq!(
        c.status(&player)
            .unwrap()
            .earned
            .iter()
            .any(|a| a.rule.id == 4),
        !from_release4
    );
    assert_eq!(c.atlas().quests.get(10).unwrap().version, 2);
    assert_eq!(c.atlas().quests.get(11).unwrap().version, 2);
    if !from_release2 {
        assert!(c.try_claim_xp(&player, &10).is_err()); // Level 1
        assert!(c.try_claim_xp(&player, &12).is_err()); // One collateral, two ordinary supplies
    }
    let claim = |quest| {
        assert!(c.try_claim_xp(&other, &quest).is_err());
        assert!(c.mock_auths(&[]).try_claim_xp(&player, &quest).is_err());
        c.claim_xp(&player, &quest);
        let auths = e.auths();
        assert_eq!(auths.len(), 1);
        assert_eq!(auths[0].0, player);
        assert!(auths[0].1.sub_invocations.is_empty());
        assert!(c.try_claim_xp(&player, &quest).is_err());
    };
    for quest in [9, 10] {
        claim(quest);
    }
    e.as_contract(&pool, || {
        let key = DataKey::Positions(player.clone());
        let mut p: Positions = e.storage().persistent().get(&key).unwrap();
        p.supply.remove(1);
        p.collateral.set(1, 1);
        e.storage().persistent().set(&key, &p);
    });
    if from_release2 {
        assert!(c.try_claim_xp(&player, &12).is_err());
    } else {
        claim(12);
    }
    if !from_release2 {
        assert!(c.try_claim_xp(&player, &13).is_err());
        update(true, false);
        claim(13);
    }
    // Even a player who met the old repayment condition cannot claim B07.
    e.ledger().set_timestamp(e.ledger().timestamp() + 5);
    update(false, false);
    assert!(c.try_claim_xp(&player, &14).is_err());
    assert!(c.try_claim_xp(&player, &11).is_err());
    update(true, false);
    assert!(c.try_claim_xp(&player, &11).is_err()); // XLM and USDC are still supplied
    update(true, true); // Only the claimed XLM supply closes. wBTC debt remains.
    if from_release2 {
        assert!(c.try_claim_xp(&player, &11).is_err()); // existing B04 v1
    } else {
        claim(11);
    }
    let st = c.status(&player).unwrap();
    let withdrawal = st.claimed.iter().find(|a| a.rule.id == 11).unwrap();
    assert_eq!(withdrawal.rule.version, if from_release2 { 1 } else { 2 });
    let expected = if from_release2 {
        (500, 40, 7)
    } else {
        (400, 50, 6)
    };
    assert_eq!((st.player.xp, st.player.energy, st.claimed.len()), expected);
    for i in 0..st.claimed.len() {
        assert_eq!(st.claimed.get(i).unwrap().rule.id, i + 8);
    }
    if from_release4 {
        assert!(!c.atlas().quests.get(3).unwrap().active);
        assert!(c.try_claim_xp(&player, &4).is_err());
        let hash = e.deployer().upload_contract_wasm(wasm.as_slice());
        c.upgrade(&1, &hash);
        assert_eq!(c.settings().schema, 2);
        println!("Upgraded the release 4 Wasm locally with all six Blend quests already claimed");
    }
    // Historical claims survive a closed position, travel away and deactivation.
    c.travel(&player, &vec![&e, 2, 1]);
    assert!(c.try_claim_xp(&player, &4).is_err());
    c.travel(&player, &vec![&e, 1, 0]);
    planet.active = false;
    planet.version += 1;
    c.configure_planet(&planet);
    let before = c.status(&player).unwrap();
    assert_eq!(before.player.xp, st.player.xp);
    assert_eq!(before.claimed.len(), st.claimed.len());
    let bonus = before.earned.iter().find(|a| a.rule.id == 4).unwrap();
    assert_eq!(
        (bonus.rule.xp, bonus.rule.energy, bonus.evidence),
        (50, 0, 4)
    );
    assert_eq!(bonus.at, st.claimed.first().unwrap().at);
    claim(4);
    let after = c.status(&player).unwrap();
    assert_eq!(after.player.xp, before.player.xp + 50);
    assert_eq!(after.player.energy, before.player.energy);
    assert_eq!(after.claimed.len(), before.claimed.len() + 1);
    assert!(!after.earned.iter().any(|a| a.rule.id == 4));
    println!("Passed one-time G04 bonus from verified Blend history");
    println!(
        "Passed B01–B06 with pinned Blend v2.1 Wasm, B07 retirement, auth and duplicate claim checks"
    );
}
