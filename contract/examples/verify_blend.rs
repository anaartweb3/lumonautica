//! Offline interoperability test with the reviewed Blend bytecode. No RPC, keys or payments.
use lumonautica::GameClient;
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
    let previous = std::env::args().nth(1).map(|path| {
        let bytes = std::fs::read(path).unwrap();
        let expected = bytesn!(
            &e,
            0xde0b9e7fc021244c3c9c77ae7c76eeb9ae6c7d7dd96c2cee4d09101c0a8c81e0
        );
        assert_eq!(
            e.crypto().sha256(&Bytes::from_slice(&e, &bytes)).to_array(),
            expected.to_array()
        );
        bytes
    });
    let id = e.register(
        previous.as_deref().unwrap_or(&wasm),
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
    if previous.is_some() {
        assert_eq!(c.atlas().quests.len(), 8);
        assert!(c.try_claim_xp(&player, &9).is_err());
        let hash = e.deployer().upload_contract_wasm(wasm.as_slice());
        c.upgrade(&1, &hash);
        assert_eq!(c.settings().schema, 2);
        assert_eq!(c.settings().release, 2);
        assert!(c.try_claim_xp(&player, &8).is_err());
        println!("Preserved the B01 claim after a local schema 2 upgrade");
    }
    assert_eq!(c.atlas().quests.len(), 14);
    assert!(c.try_claim_xp(&player, &10).is_err()); // Level 1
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
    for quest in [9, 10, 12] {
        claim(quest);
    }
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
            }
            e.storage().persistent().set(&key, &p);
        })
    };
    assert!(c.try_claim_xp(&player, &13).is_err());
    assert!(c.try_claim_xp(&player, &14).is_err());
    update(true, false);
    claim(13);
    update(false, false);
    assert!(c.try_claim_xp(&player, &14).is_err()); // same ledger
    update(true, false);
    e.ledger().set_timestamp(e.ledger().timestamp() + 5);
    assert!(c.try_claim_xp(&player, &14).is_err());
    update(false, false);
    claim(14);
    assert!(c.try_claim_xp(&player, &11).is_err());
    update(false, true);
    claim(11);
    let st = c.status(&player).unwrap();
    assert_eq!(
        (st.player.xp, st.player.energy, st.claimed.len()),
        (500, 40, 7)
    );
    for (i, id) in (8..=14).enumerate() {
        assert_eq!(st.claimed.get(i as u32).unwrap().rule.id, id);
    }
    println!(
        "Passed B01–B07 with pinned Blend v2.1 Wasm, isolated positions, auth and duplicate claim checks"
    );
}
