use super::*;
use crate::{Game, GameClient};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger},
};

#[contract]
struct MockFactory;
#[contractimpl]
impl MockFactory {
    pub fn is_pool(e: Env, pool: Address) -> bool {
        pool == Address::from_str(&e, POOL)
    }
}

#[contract]
struct MockPool;
#[contractimpl]
impl MockPool {
    pub fn get_reserve_list(e: Env) -> Vec<Address> {
        e.storage().instance().get(&0u32).unwrap()
    }
    pub fn get_positions(e: Env, address: Address) -> Positions {
        e.storage()
            .persistent()
            .get(&address)
            .unwrap_or_else(|| Positions {
                supply: Map::new(&e),
                collateral: Map::new(&e),
                liabilities: Map::new(&e),
            })
    }
}

fn game(e: &Env) -> Address {
    let admin = Address::generate(e);
    e.register(Game, (&admin, &admin, e.ledger().network_id()))
}

fn test_env() -> Env {
    let e = Env::default();
    let network = e.crypto().sha256(&soroban_sdk::Bytes::from_slice(
        &e,
        b"Test SDF Network ; September 2015",
    ));
    e.ledger().set_network_id(network.to_array());
    e.mock_all_auths();
    e
}

#[test]
fn reads_only_the_claimant_and_native_reserve_in_the_v21_pool() {
    let e = test_env();
    let id = game(&e);
    let pool = e.register_at(&Address::from_str(&e, POOL), MockPool, ());
    let factory = e.register_at(&Address::from_str(&e, FACTORY), MockFactory, ());
    let legacy = e.register_at(
        &Address::from_str(
            &e,
            "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF",
        ),
        MockPool,
        (),
    );
    let a = Address::generate(&e);
    let other = Address::generate(&e);
    let xlm = Address::from_str(&e, XLM);
    let check = |account| e.as_contract(&id, || supplied(&e, &pool, &factory, account));
    let set =
        |balance: &Positions| e.as_contract(&pool, || e.storage().persistent().set(&a, balance));
    e.as_contract(&pool, || {
        e.storage().instance().set(&0u32, &vec![&e, xlm.clone()])
    });
    assert!(!check(&a));
    let mut p = Positions {
        supply: Map::from_array(&e, [(1u32, i128::MAX)]),
        collateral: Map::from_array(&e, [(0u32, 0i128)]),
        liabilities: Map::from_array(&e, [(0u32, i128::MAX)]),
    };
    set(&p);
    assert!(!check(&a));
    p.supply.set(0, 1);
    set(&p);
    assert!(check(&a));
    assert!(!check(&other));
    p.supply.remove(0);
    set(&p);
    assert!(!check(&a));
    p.collateral.set(0, i128::MAX);
    set(&p);
    assert!(check(&a));
    e.as_contract(&legacy, || {
        e.storage().instance().set(&0u32, &vec![&e, xlm.clone()]);
        e.storage().persistent().set(&a, &p);
    });
    assert!(!e.as_contract(&id, || supplied(&e, &legacy, &factory, &a)));
    e.as_contract(&pool, || {
        e.storage()
            .instance()
            .set(&0u32, &vec![&e, other.clone(), xlm])
    });
    assert!(!check(&a));
}

#[test]
fn testnet_only_and_fails_closed_before_awarding() {
    let e = Env::default();
    let c = GameClient::new(&e, &game(&e));
    assert_eq!(c.atlas().quests.len(), 7);
    e.mock_all_auths();
    let a = Address::generate(&e);
    assert_eq!(c.try_claim_xp(&a, &ID), Err(Ok(Error::Network.into())));

    let e = test_env();
    let c = GameClient::new(&e, &game(&e));
    let q = c.atlas().quests.last().unwrap();
    assert_eq!(
        (q.id, q.home, q.xp, q.energy, q.active),
        (ID, HOME, 50, 5, true)
    );
    assert!(c.try_configure_quest(&ID, &1, &true, &500, &0).is_err());
    let a = Address::generate(&e);
    assert!(c.try_claim_xp(&a, &ID).is_err());
    c.register(&a, &String::from_str(&e, "Scout"));
    assert_eq!(c.try_claim_xp(&a, &ID), Err(Ok(Error::Unavailable.into())));
    c.travel(&a, &vec![&e, 0, 1, HOME]);
    assert!(c.mock_auths(&[]).try_claim_xp(&a, &ID).is_err());
    assert_eq!(c.try_claim_xp(&a, &ID), Err(Ok(Error::Unavailable.into())));
    e.register_at(&Address::from_str(&e, POOL), MockPool, ());
    e.register_at(&Address::from_str(&e, FACTORY), MockFactory, ());
    // Native doubles at the correct addresses still fail the production code pins.
    assert_eq!(c.try_claim_xp(&a, &ID), Err(Ok(Error::Unavailable.into())));
    let mut world = c.atlas().planets.get(HOME).unwrap();
    world.active = false;
    world.version += 1;
    c.configure_planet(&world);
    assert!(!c.atlas().quests.last().unwrap().active);
    assert_eq!(c.try_claim_xp(&a, &ID), Err(Ok(Error::Unavailable.into())));
    let st = c.status(&a).unwrap();
    assert_eq!(
        (st.player.energy, st.player.xp, st.claimed.len()),
        (90, 0, 0)
    );
    assert_eq!(st.earned.len(), 1);
    assert_eq!(st.earned.first().unwrap().rule.id, 2);
}
