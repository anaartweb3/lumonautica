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
        e.storage()
            .persistent()
            .set(&Symbol::new(&e, "ResList"), &vec![&e, native]);
        e.storage().persistent().set(
            &DataKey::Positions(player),
            &Positions {
                collateral: Map::from_array(&e, [(0, 1)]),
                liabilities: Map::new(&e),
                supply: Map::new(&e),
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
    let id = e.register(wasm.as_slice(), (&admin, &admin, e.ledger().network_id()));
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
    println!(
        "Passed B01 with pinned Blend v2.1 Wasm, isolated position, auth and duplicate claim checks"
    );
}
