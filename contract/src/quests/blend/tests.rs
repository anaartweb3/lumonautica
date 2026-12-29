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
fn genesis_external_bonus_preserves_the_claimants_verified_blend_history() {
    let e = test_env();
    let id = game(&e);
    let c = GameClient::new(&e, &id);
    let q = c.atlas().quests.get(3).unwrap();
    assert_eq!(
        (
            q.id,
            q.version,
            q.active,
            q.home,
            q.min_level,
            q.xp,
            q.energy
        ),
        (4, 3, true, 0, 1, 50, 0)
    );
    assert!(c.try_configure_quest(&4, &3, &false, &1, &0).is_err());
    assert!(c.try_configure_quest(&4, &3, &true, &999, &0).is_err());
    let visitor = Address::generate(&e);
    c.register(&visitor, &String::from_str(&e, "Visitor"));
    c.travel(&visitor, &vec![&e, 0, 1, HOME]);
    c.travel(&visitor, &vec![&e, HOME, 1, 0]);
    c.claim_xp(&visitor, &2);
    assert_eq!(
        c.try_claim_xp(&visitor, &4),
        Err(Ok(Error::Unavailable.into()))
    );

    // Model a previously verified claim for each possible first Blend quest.
    // Neither the pool nor a live position is present in this fixture.
    for (quest, name) in IDS
        .into_iter()
        .zip(["One", "Two", "Three", "Four", "Five", "Six"])
    {
        let a = Address::generate(&e);
        c.register(&a, &String::from_str(&e, name));
        let award = Award {
            rule: rule(&e, quest, true),
            evidence: 1 << HOME,
            at: 100,
        };
        e.as_contract(&id, || {
            crate::state::put(&e, &Key::Claim(a.clone(), quest), &award);
        });
        let status = c.status(&a).unwrap();
        assert_eq!(status.earned.len(), 1);
        let bonus = status.earned.first().unwrap();
        assert_eq!(
            (bonus.rule.id, bonus.at, bonus.evidence),
            (4, 100, 1 << HOME)
        );
        assert!(c.mock_auths(&[]).try_claim_xp(&a, &4).is_err());
        c.claim_xp(&a, &4);
        assert_eq!(c.try_claim_xp(&a, &4), Err(Ok(Error::Claimed.into())));
        let status = c.status(&a).unwrap();
        assert_eq!((status.player.xp, status.player.energy), (50, 100));
        assert!(status.earned.is_empty());
        assert_eq!(status.claimed.len(), 2);
    }
    assert_eq!(
        c.try_claim_xp(&visitor, &4),
        Err(Ok(Error::Unavailable.into()))
    );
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
    let check =
        |account| e.as_contract(&id, || qualifies(&e, &pool, &factory, account, XLM_SUPPLY));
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
    assert!(!e.as_contract(&id, || qualifies(&e, &legacy, &factory, &a, XLM_SUPPLY)));
    e.as_contract(&pool, || {
        e.storage()
            .instance()
            .set(&0u32, &vec![&e, other.clone(), xlm])
    });
    assert!(!check(&a));
}

#[test]
fn counts_distinct_pinned_reserves_and_rechecks_after_withdrawal() {
    let e = test_env();
    let id = game(&e);
    let pool = e.register_at(&Address::from_str(&e, POOL), MockPool, ());
    let factory = e.register_at(&Address::from_str(&e, FACTORY), MockFactory, ());
    let a = Address::generate(&e);
    let reserves = [XLM, WETH, WBTC, USDC].map(|s| Address::from_str(&e, s));
    let mut list = Vec::from_array(&e, reserves);
    let mut p = Positions {
        supply: Map::from_array(&e, [(0, i128::MAX), (3, 1), (4, 1)]),
        collateral: Map::from_array(&e, [(0, i128::MAX)]),
        liabilities: Map::from_array(&e, [(1, i128::MAX)]),
    };
    let set = |p: &Positions, list: &Vec<Address>| {
        e.as_contract(&pool, || {
            e.storage().instance().set(&0u32, list);
            e.storage().persistent().set(&a, p);
        })
    };
    let check = |quest| e.as_contract(&id, || qualifies(&e, &pool, &factory, &a, quest));
    set(&p, &list);
    assert!(check(USDC_SUPPLY));
    assert!(!check(DIVERSITY));
    p.collateral.set(2, 1);
    set(&p, &list);
    assert!(check(DIVERSITY));
    p.supply.remove(3);
    set(&p, &list);
    assert!(!check(USDC_SUPPLY));
    assert!(!check(DIVERSITY));
    p.supply.set(1, 1);
    set(&p, &list);
    assert!(check(DIVERSITY));
    p.collateral.set(3, 1);
    p.supply.remove(0);
    p.collateral.remove(0);
    set(&p, &list);
    assert!(check(USDC_SUPPLY));
    assert!(check(DIVERSITY));
    list.set(3, Address::generate(&e));
    set(&p, &list);
    assert!(!check(USDC_SUPPLY));
    assert!(!check(DIVERSITY));
}

#[test]
fn closing_positions_requires_the_same_wallet_prior_claim_and_reviewed_reserves() {
    let e = test_env();
    let id = game(&e);
    let pool = e.register_at(&Address::from_str(&e, POOL), MockPool, ());
    let factory = e.register_at(&Address::from_str(&e, FACTORY), MockFactory, ());
    let a = Address::generate(&e);
    let other = Address::generate(&e);
    let list = Vec::from_array(&e, RESERVES.map(|s| Address::from_str(&e, s)));
    let check = |who, quest| e.as_contract(&id, || qualifies(&e, &pool, &factory, who, quest));
    let set = |p: &Positions, reserves: &Vec<Address>| {
        e.as_contract(&pool, || {
            e.storage().instance().set(&0u32, reserves);
            e.storage().persistent().set(&a, p);
        })
    };
    let mut p = Positions {
        supply: Map::new(&e),
        collateral: Map::new(&e),
        liabilities: Map::new(&e),
    };
    set(&p, &list);
    assert!(!check(&a, WITHDRAWAL));
    e.as_contract(&id, || {
        let award = Award {
            rule: rule(&e, USDC_SUPPLY, true),
            evidence: 1 << HOME,
            at: e.ledger().timestamp(),
        };
        crate::state::put(&e, &Key::Claim(a.clone(), USDC_SUPPLY), &award);
    });
    assert!(!check(&a, WITHDRAWAL));
    e.ledger().set_timestamp(e.ledger().timestamp() + 1);
    assert!(check(&a, WITHDRAWAL));
    assert!(!check(&other, WITHDRAWAL));
    let mut changed = list.clone();
    changed.set(3, Address::generate(&e));
    set(&p, &changed);
    assert!(!check(&a, WITHDRAWAL));
    p.supply.set(3, 1);
    set(&p, &list);
    assert!(!check(&a, WITHDRAWAL));
    assert!(!check(&a, COLLATERAL));
    p.supply.remove(3);
    p.collateral.set(3, i128::MAX);
    p.liabilities.set(3, i128::MAX);
    p.collateral.set(0, 1);
    set(&p, &changed);
    assert!(!check(&a, COLLATERAL));
    assert!(!check(&a, BORROW));
    set(&p, &list);
    assert!(check(&a, COLLATERAL));
    assert!(check(&a, BORROW));
    p.collateral.set(0, 0);
    p.supply.set(0, i128::MAX);
    p.collateral.set(99, 1);
    set(&p, &list);
    // One collateral reserve, even with separate supply, debt and unknown tokens.
    assert!(!check(&a, COLLATERAL));
    p.collateral.set(1, 1);
    set(&p, &list);
    assert!(check(&a, COLLATERAL));
    p.liabilities.remove(3);
    set(&p, &list);
    assert!(!check(&a, WITHDRAWAL));
    p.collateral.remove(3);
    // Closing a claimed USDC supply qualifies even with a residual wBTC loan.
    p.liabilities.set(2, 1);
    set(&p, &list);
    assert!(check(&a, WITHDRAWAL));
    assert!(!check(&other, WITHDRAWAL));
    p.supply.set(3, 1);
    set(&p, &list);
    assert!(!check(&a, WITHDRAWAL));
    p.supply.remove(3);
    p.liabilities.remove(2);
    p.liabilities.set(99, 1);
    set(&p, &list);
    assert!(!check(&a, BORROW));
    assert!(check(&a, WITHDRAWAL));
    set(&p, &changed);
    assert!(!check(&a, WITHDRAWAL));
}

#[test]
fn testnet_only_and_fails_closed_before_awarding() {
    let e = Env::default();
    let c = GameClient::new(&e, &game(&e));
    assert_eq!(c.atlas().quests.len(), 8);
    assert!(!c.atlas().quests.get(3).unwrap().active);
    e.mock_all_auths();
    let a = Address::generate(&e);
    for id in IDS {
        assert_eq!(c.try_claim_xp(&a, &id), Err(Ok(Error::Network.into())));
    }

    let e = test_env();
    let c = GameClient::new(&e, &game(&e));
    let quests = c.atlas().quests;
    assert_eq!(quests.len(), 14);
    assert!(!quests.iter().any(|q| q.id == RETIRED_DEBT_FREE));
    assert!(
        c.try_configure_quest(&RETIRED_DEBT_FREE, &1, &true, &100, &10)
            .is_err()
    );
    for (id, level, xp, energy) in [
        (8, 1, 50, 5),
        (9, 1, 50, 5),
        (10, 2, 100, 10),
        (11, 1, 50, 5),
        (12, 1, 50, 5),
        (13, 2, 100, 10),
    ] {
        let q = quests.get(id - 1).unwrap();
        assert_eq!(
            q.version,
            if matches!(id, WITHDRAWAL | COLLATERAL) {
                2
            } else {
                1
            }
        );
        assert_eq!(
            (q.id, q.home, q.min_level, q.xp, q.energy, q.active),
            (id, HOME, level, xp, energy, true)
        );
        assert!(c.try_configure_quest(&id, &1, &true, &500, &0).is_err());
    }
    let a = Address::generate(&e);
    assert!(c.try_claim_xp(&a, &XLM_SUPPLY).is_err());
    c.register(&a, &String::from_str(&e, "Scout"));
    for id in IDS {
        assert_eq!(c.try_claim_xp(&a, &id), Err(Ok(Error::Unavailable.into())));
    }
    c.travel(&a, &vec![&e, 0, 1, HOME]);
    assert!(c.mock_auths(&[]).try_claim_xp(&a, &USDC_SUPPLY).is_err());
    assert_eq!(
        c.try_claim_xp(&a, &XLM_SUPPLY),
        Err(Ok(Error::Unavailable.into()))
    );
    assert_eq!(c.try_claim_xp(&a, &DIVERSITY), Err(Ok(Error::Level.into())));
    assert_eq!(c.try_claim_xp(&a, &BORROW), Err(Ok(Error::Level.into())));
    assert_eq!(
        c.try_claim_xp(&a, &RETIRED_DEBT_FREE),
        Err(Ok(Error::Unavailable.into()))
    );
    e.register_at(&Address::from_str(&e, POOL), MockPool, ());
    e.register_at(&Address::from_str(&e, FACTORY), MockFactory, ());
    // Native doubles at the correct addresses still fail the production code pins.
    assert_eq!(
        c.try_claim_xp(&a, &USDC_SUPPLY),
        Err(Ok(Error::Unavailable.into()))
    );
    let mut world = c.atlas().planets.get(HOME).unwrap();
    world.active = false;
    world.version += 1;
    c.configure_planet(&world);
    for id in IDS {
        assert!(!c.atlas().quests.get(id - 1).unwrap().active);
        assert_eq!(c.try_claim_xp(&a, &id), Err(Ok(Error::Unavailable.into())));
    }
    let st = c.status(&a).unwrap();
    assert_eq!(
        (st.player.energy, st.player.xp, st.claimed.len()),
        (90, 0, 0)
    );
    assert_eq!(st.earned.len(), 1);
    assert_eq!(st.earned.first().unwrap().rule.id, 2);
}
