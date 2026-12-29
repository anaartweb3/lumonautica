extern crate std;
use super::*;
use soroban_sdk::{
    Bytes,
    testutils::{Address as _, Ledger},
    vec,
};
use std::format;

fn s(e: &Env, x: &str) -> String {
    String::from_str(e, x)
}
fn setup() -> (Env, Address, Address, Address) {
    let e = Env::default();
    let admin = Address::generate(&e);
    let receiver = Address::generate(&e);
    let id = e.register(Game, (&admin, &receiver, e.ledger().network_id()));
    (e, id, admin, receiver)
}
fn user(c: &GameClient, name: &str) -> Address {
    let a = Address::generate(&c.env);
    c.register(&a, &s(&c.env, name));
    a
}
fn explore(c: &GameClient, a: &Address) {
    let e = &c.env;
    c.travel(a, &vec![e, 0, 1]);
    assert_eq!(c.try_claim_xp(a, &2), Err(Ok(Error::ClaimPlanet.into())));
    c.travel(a, &vec![e, 1, 2]);
    c.travel(a, &vec![e, 2, 3]);
    c.travel(a, &vec![e, 3, 4]);
    c.travel(a, &vec![e, 4, 3, 5]);
    c.travel(a, &vec![e, 5, 3, 0]);
    c.claim_xp(a, &2);
    c.claim_xp(a, &3);
}
fn free<'a>(e: &Env, id: &Address, r: &Address) -> GameClient<'a> {
    e.mock_all_auths();
    let c = GameClient::new(e, id);
    c.set_fee(&0, r);
    c
}
fn create(c: &GameClient, a: &Address, name: &str, open: bool) -> u32 {
    let conf = c.settings();
    c.create_guild(
        a,
        &s(&c.env, name),
        &s(&c.env, ""),
        &open,
        &conf.fee,
        &conf.recipient,
    )
}

#[test]
fn thresholds_and_clock_properties() {
    for l in 2u64..=10000 {
        let t = 50 * l * (l - 1);
        for (xp, want) in [(t - 1, l - 1), (t, l), (t + 1, l)] {
            assert_eq!(players::level(xp), want as u32)
        }
    }
    assert_eq!(players::level(2450), 7);
    let max = players::level(u64::MAX) as u128;
    assert!(50 * max * (max - 1) <= u64::MAX as u128 && 50 * (max + 1) * max > u64::MAX as u128);
    let e = Env::default();
    let mut p = Player {
        name: s(&e, "Ada"),
        xp: 0,
        energy: 0,
        clock: 0,
        guild: 0,
        generation: 0,
    };
    players::refresh(&mut p, 359);
    assert_eq!((p.energy, p.clock), (0, 0));
    players::refresh(&mut p, 360);
    assert_eq!((p.energy, p.clock), (1, 360));
    players::refresh(&mut p, 36000);
    assert_eq!((p.energy, p.clock), (100, 36000));
    let (mut now, mut seconds, mut seed) = (36000u64, 36000u64, 1u64);
    for _ in 0..5000 {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        let dt = (seed >> 32) % 4500;
        now += dt;
        seconds = (seconds + dt).min(36000);
        players::refresh(&mut p, now);
        assert_eq!(p.energy as u64, seconds / 360);
        let cost = (seed % 101).min(seconds / 360);
        p.energy -= cost as u32;
        seconds -= cost * 360;
    }
}

#[test]
fn identity_and_graph() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Ada");
    let other = Address::generate(&e);
    for name in [
        "adA",
        "Admin",
        " a ",
        "ab",
        "some-name",
        "πππ",
        "abcdefghijklmnopqrstuvwxyz12345",
    ] {
        assert!(c.try_register(&other, &s(&e, name)).is_err());
    }
    assert!(c.player(&other).is_none());
    assert!(c.try_register(&a, &s(&e, "Other")).is_err());
    c.register(&other, &s(&e, "Other"));
    for route in [
        vec![&e, 1, 0],
        vec![&e, 0, 0],
        vec![&e, 0, 2],
        vec![&e, 0, 1, 0],
        vec![&e, 0, 99],
        vec![&e, 0],
    ] {
        assert!(c.try_travel(&a, &route).is_err());
    }
    assert_eq!(c.status(&a).unwrap().player.energy, 100);
    let mut p = c.atlas().planets.get(3).unwrap();
    p.active = false;
    p.version += 1;
    c.configure_planet(&p);
    // Isolate Reflx from both Aquarius and Reflector.
    let mut disconnected = c.atlas().paths;
    disconnected.set(3, 149);
    disconnected.set(5, 0);
    disconnected.set(9, 16);
    assert_eq!(
        c.try_edit_edges(&disconnected, &None),
        Err(Ok(Error::Disconnected.into()))
    );
    c.travel(&a, &vec![&e, 0, 3, 5]);
    let st = c.status(&a).unwrap();
    assert_eq!((st.player.energy, st.location.visited), (90, 33));
    c.travel(&a, &vec![&e, 5, 3]);
    c.travel(&a, &vec![&e, 3, 0]);
    for _ in 0..8 {
        c.travel(&a, &vec![&e, 0, 1]);
        c.travel(&a, &vec![&e, 1, 0])
    }
    assert!(c.try_travel(&a, &vec![&e, 0, 3]).is_err());
    assert_eq!(c.status(&a).unwrap().location.planet, 0);
    e.ledger().set_timestamp(1801);
    c.travel(&a, &vec![&e, 0, 3]);
    assert_eq!(c.player(&a).unwrap().clock, 1800);
}
#[test]
fn any_five_destinations_including_soroban_meridian_and_curve() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Nova");
    let worlds = c.atlas().planets;
    assert_eq!(worlds.len(), 11);
    for (i, name) in [(6, "Soroban"), (7, "Meridian")] {
        let mut p = worlds.get(i).unwrap();
        assert_eq!(p.name, s(&e, name));
        assert!(p.active && p.art == i && p.url.is_empty());
        p.version += 1;
        c.configure_planet(&p);
        p.art = 11;
        p.version += 1;
        assert!(c.try_configure_planet(&p).is_err());
    }
    c.travel(&a, &vec![&e, 0, 6, 7]);
    assert_eq!(c.status(&a).unwrap().location.visited, 1 | (1 << 7));
    assert!(c.try_claim_xp(&a, &2).is_err());
    c.travel(&a, &vec![&e, 7, 6]);
    c.travel(&a, &vec![&e, 6, 7]);
    c.travel(&a, &vec![&e, 7, 3]);
    c.travel(&a, &vec![&e, 3, 2]);
    assert!(c.try_claim_xp(&a, &3).is_err());
    c.travel(&a, &vec![&e, 2, 8]);
    c.travel(&a, &vec![&e, 8, 2, 1, 0]);
    c.claim_xp(&a, &2);
    c.claim_xp(&a, &3);
    let st = c.status(&a).unwrap();
    assert_eq!((st.player.energy, st.level, st.player.xp), (50, 2, 100));
    assert_eq!(st.location.planet, 0);
    c.travel(&a, &vec![&e, 0, 3, 4]);
    assert!(c.try_claim_xp(&a, &3).is_err());
}

#[test]
fn all_planets_counts_landings_and_pays_once() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Voyager");
    let g = create(&c, &a, "Trailblazers", true);
    let atlas = c.atlas();
    let q = atlas.quests.get(6).unwrap();
    assert_eq!(
        (q.id, q.xp, q.energy, q.min_level, q.difficulty),
        (7, 100, 0, 1, 2)
    );
    assert!(q.active && matches!(q.objective, quests::Objective::AllPlanets));
    assert!(c.try_configure_quest(&7, &1, &true, &101, &0).is_err());
    assert!(c.try_configure_quest(&7, &1, &false, &100, &0).is_err());
    c.travel(&a, &vec![&e, 0, 1]);
    c.travel(&a, &vec![&e, 1, 2]);
    c.travel(&a, &vec![&e, 2, 8]);
    c.travel(&a, &vec![&e, 8, 4]);
    c.travel(&a, &vec![&e, 4, 3]);
    c.travel(&a, &vec![&e, 3, 5]);
    c.travel(&a, &vec![&e, 5, 3, 7, 6]); // Passing through Meridian is not a landing.
    assert_eq!(c.status(&a).unwrap().location.visited, 383);
    assert!(c.try_claim_xp(&a, &7).is_err());
    c.travel(&a, &vec![&e, 6, 7]);
    assert_eq!(c.status(&a).unwrap().location.visited, 511);
    assert!(c.try_claim_xp(&a, &7).is_err());
    c.travel(&a, &vec![&e, 7, 3, 5, 9]);
    assert_eq!(c.status(&a).unwrap().location.visited, 1023);
    assert!(c.try_claim_xp(&a, &7).is_err());
    e.ledger().set_timestamp(33);
    c.travel(&a, &vec![&e, 9, 5, 3, 0, 6, 10]);
    let before = c.status(&a).unwrap();
    let earned = before.earned.get(3).unwrap();
    assert_eq!((earned.rule.id, earned.evidence, earned.at), (7, 2047, 33));
    assert_eq!(before.player.xp, 0);
    assert_eq!(c.try_claim_xp(&a, &7), Err(Ok(Error::ClaimPlanet.into())));
    c.travel(&a, &vec![&e, 10, 1, 0]);
    assert!(c.mock_auths(&[]).try_claim_xp(&a, &7).is_err());
    c.claim_xp(&a, &7);
    assert!(c.try_claim_xp(&a, &7).is_err());
    let after = c.status(&a).unwrap();
    assert_eq!(after.player.energy, before.player.energy - 10);
    assert_eq!(
        (after.player.xp, after.level, c.guild(&g).score),
        (100, 2, 2)
    );
    assert_eq!((after.earned.len(), after.claimed.len()), (3, 1));
    assert_eq!(after.claimed.first().unwrap().rule.id, 7);
}

#[test]
fn migration_honors_completed_maps_without_awarding_incomplete_ones() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    // Schema 1 shipped with the eight-world map. Recreate it before exploration.
    let expanded = c.atlas();
    let curve = expanded.planets.get(8).unwrap();
    e.as_contract(&id, || {
        for i in 8..11 {
            remove(&e, &Key::Planet(i));
        }
        put(&e, &Key::Graph, &vec![&e, 74u32, 5, 10, 181, 8, 8, 129, 72]);
    });
    let prior = user(&c, "Pioneer");
    let partial = user(&c, "Scout");
    for a in [&prior, &partial] {
        explore(&c, a);
        c.travel(a, &vec![&e, 0, 3, 7]);
    }
    c.travel(&prior, &vec![&e, 7, 6]);
    e.as_contract(&id, || {
        let mut old = raw(&e);
        old.schema = 1;
        e.storage().instance().set(&Key::Settings, &old);
        remove(&e, &Key::Quest(7));
        remove(&e, &Key::Earned(prior.clone(), 7));
    });
    e.ledger().set_timestamp(40);
    assert!(c.try_status(&prior).is_err());
    assert!(c.mock_auths(&[]).try_migrate(&1).is_err());
    assert!(c.try_migrate(&0).is_err());
    c.migrate(&1);
    assert!(c.try_migrate(&1).is_err());
    assert_eq!(c.settings().schema, 2);
    assert!(c.try_claim_xp(&partial, &7).is_err());
    let st = c.status(&prior).unwrap();
    assert_eq!(
        (st.player.xp, st.claimed.len(), st.earned.len()),
        (100, 2, 1)
    );
    let q = st.earned.first().unwrap();
    assert_eq!((q.rule.id, q.at, q.evidence), (7, 40, 255));

    // Expanding the map preserves earlier earnings and changes the target for others.
    let edges = vec![&e, 74, 5, 266, 181, 264, 8, 129, 72, 20];
    let new = Some(curve.clone());
    assert!(c.try_edit_edges(&edges, &new).is_err());
    e.ledger().set_timestamp(41);
    let mut invalid = curve;
    invalid.url = s(&e, "https://defillama.com/protocol/other");
    assert!(c.try_edit_edges(&edges, &Some(invalid)).is_err());
    assert_eq!(c.atlas().planets.len(), 8);
    c.edit_edges(&edges, &new);
    assert!(c.try_edit_edges(&edges, &new).is_err());
    c.travel(&partial, &vec![&e, 7, 6]);
    assert!(c.try_claim_xp(&partial, &7).is_err());
    c.travel(&partial, &vec![&e, 6, 0, 1, 2, 8]);
    assert_eq!(
        c.status(&partial).unwrap().earned.first().unwrap().evidence,
        511
    );
    // Exercise both edits separately. A nine-world award remains claimable.
    let ten = vec![&e, 74, 5, 266, 181, 776, 520, 129, 72, 20, 48];
    let reflector = expanded.planets.get(9).unwrap();
    let thruput = expanded.planets.get(10).unwrap();
    assert!(c.try_edit_edges(&ten, &Some(thruput.clone())).is_err());
    let mut wrong_url = reflector.clone();
    wrong_url.url = thruput.url.clone();
    assert!(c.try_edit_edges(&ten, &Some(wrong_url)).is_err());
    c.edit_edges(&ten, &Some(reflector));
    assert!(c.try_travel(&partial, &vec![&e, 8, 2, 1, 10]).is_err());
    c.edit_edges(&expanded.paths, &Some(thruput));
    c.travel(&partial, &vec![&e, 8, 2, 1, 0]);
    c.travel(&prior, &vec![&e, 6, 0]);
    c.claim_xp(&partial, &7);
    assert_eq!(
        c.status(&partial).unwrap().claimed.get(2).unwrap().evidence,
        511
    );
    c.claim_xp(&prior, &7);
    c.travel(&prior, &vec![&e, 0, 3, 4, 8]);
    assert!(c.try_claim_xp(&prior, &7).is_err());
    let st = c.status(&prior).unwrap();
    assert_eq!(st.player.xp, 200);
    assert!(st.earned.is_empty());
    assert_eq!(st.claimed.get(2).unwrap().evidence, 255);
}

#[test]
fn walkthroughs_and_leadership() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let founder = user(&c, "Ada");
    let a = user(&c, "Grace");
    let g = create(&c, &founder, "Orion", true);
    assert_eq!(c.guild(&g).score, 1);
    assert!(c.try_join(&a, &g).is_err());
    assert_eq!(
        c.try_claim_xp(&founder, &1),
        Err(Ok(Error::ClaimPlanet.into()))
    );
    c.travel(&founder, &vec![&e, 0, 3, 7]);
    c.claim_xp(&founder, &1);
    c.travel(&founder, &vec![&e, 7, 3, 0]);
    c.claim_xp(&founder, &2);
    assert_eq!(c.guild(&g).score, 2);
    explore(&c, &a);
    let st = c.status(&a).unwrap();
    assert_eq!((st.player.xp, st.player.energy, st.level), (100, 60, 2));
    c.join(&a, &g);
    c.travel(&a, &vec![&e, 0, 3, 7]);
    c.claim_xp(&a, &1);
    assert_eq!(c.player(&a).unwrap().xp, 150);
    assert!(c.try_claim_xp(&a, &1).is_err());
    assert!(c.try_claim_xp(&a, &4).is_err());
    assert_eq!(c.guild(&g).score, 4);
    assert!(c.try_leave(&founder, &g).is_err());
    assert!(c.try_change_role(&a, &g, &a, &true).is_err());
    c.change_role(&founder, &g, &a, &true);
    assert!(c.try_remove(&a, &g, &founder).is_err());
    c.offer_leadership(&founder, &g, &Some(a.clone()));
    assert!(c.try_accept_leadership(&founder, &g).is_err());
    c.accept_leadership(&a, &g);
    c.remove(&a, &g, &founder);
    c.leave(&a, &g);
    assert!(c.guild(&g).archived);
    assert!(c.try_join(&a, &g).is_err());
    assert_ne!(g, create(&c, &founder, "Orion", false));
    assert_eq!(c.player(&a).unwrap().xp, 150);
}
#[test]
fn requests_edits_and_late_claim() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let m = user(&c, "Mars");
    let n = user(&c, "Neptune");
    let a = user(&c, "Apollo");
    let g = create(&c, &m, "Mars", false);
    let h = create(&c, &n, "Mercury", true);
    explore(&c, &a);
    c.apply(&a, &g);
    c.withdraw_request(&a, &g);
    assert!(c.try_approve(&m, &g, &a).is_err());
    c.apply(&a, &g);
    c.configure_quest(&1, &1, &true, &300, &85);
    c.join(&a, &h);
    c.leave(&a, &h);
    assert!(c.try_approve(&m, &g, &a).is_err());
    c.apply(&a, &g);
    assert!(c.try_approve(&n, &g, &a).is_err());
    c.approve(&m, &g, &a);
    c.configure_quest(&1, &2, &false, &5, &0);
    c.travel(&a, &vec![&e, 0, 3, 7]);
    assert!(c.try_claim_xp(&a, &1).is_err());
    assert_eq!(c.status(&a).unwrap().earned.first().unwrap().rule.xp, 300);
    e.ledger().set_timestamp(12600);
    c.claim_xp(&a, &1);
    assert_eq!(c.guild(&g).score, 4);
    assert_eq!(c.guild(&h).score, 1);
    assert_eq!(c.player(&a).unwrap().energy, 0);
    assert!(c.try_configure_quest(&4, &1, &true, &50, &0).is_err());
    assert!(c.try_configure_quest(&3, &1, &true, &1, &0).is_err());
}
#[test]
fn capacity_and_membership_properties() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let leader = user(&c, "Captain");
    let g = create(&c, &leader, "Test guild", true);
    let mut users = std::vec::Vec::new();
    for i in 0..50 {
        let a = user(&c, &format!("Test_{i}"));
        e.as_contract(&id, || {
            players::spend(&e, &a, 0, 100 + i);
        });
        if i < 49 {
            c.join(&a, &g)
        } else {
            assert!(c.try_join(&a, &g).is_err())
        }
        users.push(a);
    }
    let mut seed = 91u64;
    for _ in 0..120 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let a = &users[(seed % 50) as usize];
        let before = c.player(a).unwrap();
        if before.guild != 0 {
            if seed & 4 == 0 {
                c.remove(&leader, &g, a)
            } else {
                c.leave(a, &g)
            }
        } else if c.guild(&g).members.len() < 50 {
            c.join(a, &g)
        }
        let guild = c.guild(&g);
        assert_eq!(guild.score, 1 + 2 * (guild.members.len() as u64 - 1));
        assert_eq!(guild.leader, leader);
        assert!(guild.members.contains(&leader));
        assert_eq!(before.xp, c.player(a).unwrap().xp);
    }
}
#[contract]
struct LocalWallet;
#[contractimpl]
impl LocalWallet {
    pub fn signup(e: Env, game: Address) {
        GameClient::new(&e, &game).register(&e.current_contract_address(), &s(&e, "Genuine"));
    }
}
#[test]
fn contract_invoker_authorization_without_mocks() {
    let (e, id, _, r) = setup();
    let c = GameClient::new(&e, &id);
    let wallet = e.register(LocalWallet, ());
    assert!(c.try_register(&wallet, &s(&e, "Imposter")).is_err());
    LocalWalletClient::new(&e, &wallet).signup(&id);
    assert_eq!(c.player(&wallet).unwrap().name, s(&e, "Genuine"));
    assert!(c.try_travel(&wallet, &vec![&e, 0, 1]).is_err());
    assert!(c.try_claim_xp(&wallet, &1).is_err());
    assert!(c.try_set_fee(&0, &r).is_err());
    assert!(
        c.try_upgrade(&1, &BytesN::from_array(&e, &[1; 32]))
            .is_err()
    );
}
#[contract]
struct LocalToken;
#[contractimpl]
impl LocalToken {
    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let db = e.storage().persistent();
        let bal: i128 = db.get(&from).unwrap_or(0);
        assert!(amount <= bal);
        db.set(&from, &(bal - amount));
        db.set(&to, &amount);
    }
}
#[test]
fn fee_atomicity_and_admin() {
    let (e, id, _, r) = setup();
    e.mock_all_auths();
    let sac = e
        .deployer()
        .with_stellar_asset(Bytes::from_array(&e, &[0; 4]))
        .deployed_address();
    e.register_at(&sac, LocalToken, ());
    let c = GameClient::new(&e, &id);
    let a = user(&c, "Astra");
    let name = s(&e, "Atlas");
    let desc = s(&e, "");
    for (fee, who) in [(99, &r), (500_000_000, &a), (500_000_000, &r)] {
        assert!(
            c.try_create_guild(&a, &name, &desc, &true, &fee, who)
                .is_err()
        );
        assert_eq!(c.player(&a).unwrap().guild, 0);
    }
    e.as_contract(&sac, || e.storage().persistent().set(&a, &500_000_000i128));
    assert_eq!(create(&c, &a, "Atlas", true), 1);
    e.as_contract(&sac, || {
        assert_eq!(
            e.storage().persistent().get::<_, i128>(&r),
            Some(500_000_000)
        )
    });
    assert!(c.try_set_fee(&-1, &r).is_err());
    assert!(c.try_set_fee(&1_000_000_001, &r).is_err());
    assert!(c.try_set_fee(&1, &id).is_err());
    c.set_fee(&1_000_000_000, &r);
    c.offer_admin(&Some(a.clone()));
    c.accept_admin();
    assert_eq!(c.settings().admin, a);
    assert!(c.try_accept_admin().is_err());
    assert!(c.try_migrate(&0).is_err());
    assert!(
        c.try_upgrade(&2, &BytesN::from_array(&e, &[1; 32]))
            .is_err()
    );
}
#[test]
fn milestone_counts_and_overflow() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Orbit");
    let mut counts = quests::Counts {
        visits: 62,
        homes: 6,
        medium: 4,
    };
    let catalog = c.atlas().quests;
    for id in [5, 6] {
        assert!(!catalog.get(id - 1).unwrap().active);
        assert!(c.try_configure_quest(&id, &1, &true, &1, &0).is_err());
    }
    assert!(!quests::progress(&counts, &catalog.get(4).unwrap()));
    assert!(!quests::progress(&counts, &catalog.get(5).unwrap()));
    counts.homes |= 1;
    counts.medium += 1;
    assert!(quests::progress(&counts, &catalog.get(4).unwrap()));
    assert!(quests::progress(&counts, &catalog.get(5).unwrap()));
    c.travel(&a, &vec![&e, 0, 1]);
    c.travel(&a, &vec![&e, 1, 0]);
    e.as_contract(&id, || {
        let mut p = players::read(&e, &a);
        p.xp = u64::MAX;
        put(&e, &Key::Player(a.clone()), &p);
    });
    assert!(c.try_claim_xp(&a, &2).is_err());
    assert_eq!(c.status(&a).unwrap().earned.len(), 1);
}

#[test]
fn testnet_milestones_require_distinct_claims_and_exclude_retired_b07() {
    let e = Env::default();
    e.ledger().set_network_id(
        e.crypto()
            .sha256(&Bytes::from_slice(&e, b"Test SDF Network ; September 2015"))
            .to_array(),
    );
    let admin = Address::generate(&e);
    let id = e.register(Game, (&admin, &admin, e.ledger().network_id()));
    let c = free(&e, &id, &admin);
    let a = user(&c, "Nova");
    let b = user(&c, "Comet");
    for (quest, level, difficulty, xp) in [(5, 3, 2, 150), (6, 5, 3, 300)] {
        let q = c.atlas().quests.get(quest - 1).unwrap();
        assert!(q.active);
        assert_eq!(
            (q.version, q.home, q.min_level, q.difficulty, q.xp, q.energy),
            (2, 0, level, difficulty, xp, 0)
        );
        assert!(c.try_configure_quest(&quest, &2, &false, &1, &0).is_err());
    }
    let seed = |xp, homes, medium| {
        e.as_contract(&id, || {
            let mut player = players::read(&e, &a);
            player.xp = xp;
            put(&e, &Key::Player(a.clone()), &player);
            put(
                &e,
                &Key::Counts(a.clone()),
                &quests::Counts {
                    visits: 510,
                    homes,
                    medium,
                },
            );
        })
    };
    let three = 1 | (1 << 2) | (1 << 7);
    for (xp, homes) in [
        (299, three),
        (300, 1 | (1 << 2)),
        (300, three - 1 + (1 << 6)),
    ] {
        seed(xp, homes, 0);
        assert!(c.status(&a).unwrap().earned.is_empty());
        assert_eq!(c.try_claim_xp(&a, &5), Err(Ok(Error::Unavailable.into())));
    }
    seed(1000, three, 4);
    e.as_contract(&id, || {
        let mut old = quests::blend::rule(&e, 13, true);
        old.id = quests::blend::RETIRED_DEBT_FREE;
        old.objective = quests::Objective::BlendDebtFree;
        put(
            &e,
            &Key::Claim(a.clone(), old.id),
            &Award {
                rule: old,
                evidence: 4,
                at: 1,
            },
        );
    });
    assert!(c.mock_auths(&[]).try_claim_xp(&a, &5).is_err());
    c.claim_xp(&a, &5);
    assert_eq!(c.try_claim_xp(&a, &5), Err(Ok(Error::Claimed.into())));
    assert_eq!(c.try_claim_xp(&a, &6), Err(Ok(Error::Unavailable.into())));
    assert!(c.status(&a).unwrap().earned.is_empty());
    seed(1250, three, 6);
    assert!(c.status(&b).unwrap().earned.is_empty());
    c.travel(&a, &vec![&e, 0, 1]);
    assert_eq!(c.try_claim_xp(&a, &6), Err(Ok(Error::ClaimPlanet.into())));
    c.travel(&a, &vec![&e, 1, 0]);
    c.claim_xp(&a, &6);
    let status = c.status(&a).unwrap();
    assert_eq!(status.player.xp, 1550);
    assert_eq!(
        status
            .claimed
            .iter()
            .find(|x| x.rule.id == 6)
            .unwrap()
            .evidence,
        5
    );
    assert!(status.claimed.iter().any(|x| x.rule.id == 14));
    assert_eq!(c.try_claim_xp(&a, &6), Err(Ok(Error::Claimed.into())));
}

#[test]
fn schema_guard_migration_preserves_awards_and_renewal() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Unity");
    c.travel(&a, &vec![&e, 0, 1]);
    e.as_contract(&id, || {
        let mut old = raw(&e);
        old.schema = 0;
        e.storage().instance().set(&Key::Settings, &old);
        remove(&e, &Key::Quest(7));
    });
    assert!(c.try_claim_xp(&a, &2).is_err());
    assert!(c.try_migrate(&1).is_err());
    c.migrate(&0);
    assert_eq!(c.settings().schema, SCHEMA);
    assert!(c.try_migrate(&0).is_err());
    c.renew(&vec![&e, Key::Earned(a.clone(), 2), Key::Player(a.clone())]);
    c.travel(&a, &vec![&e, 1, 0]);
    c.claim_xp(&a, &2);
    assert_eq!(c.player(&a).unwrap().xp, 50);
    assert!(c.try_claim_xp(&a, &2).is_err());
}

#[test]
fn stale_edges_network_and_guild_identity() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Luna");
    let b = user(&c, "Solar");
    let g = create(&c, &a, "Comet", true);
    assert!(
        c.try_create_guild(&b, &s(&e, "COMET"), &s(&e, ""), &true, &0, &r)
            .is_err()
    );
    let mut edges = c.atlas().paths;
    edges.set(0, edges.get_unchecked(0) & !(1 << 1));
    edges.set(1, edges.get_unchecked(1) & !1);
    c.edit_edges(&edges, &None);
    assert!(c.try_travel(&a, &vec![&e, 0, 1]).is_err());
    assert_eq!(c.status(&a).unwrap().player.energy, 100);
    c.configure_quest(&1, &1, &false, &1000, &99);
    c.leave(&a, &g);
    c.travel(&a, &vec![&e, 0, 3, 7]);
    c.claim_xp(&a, &1);
    assert_eq!(c.player(&a).unwrap().xp, 50);
    create(&c, &b, "COMET", true);
    c.configure_quest(&1, &2, &true, &3000, &0);
    assert!(c.try_claim_xp(&b, &1).is_err());
    e.ledger().set_network_id([7; 32]);
    assert!(c.try_travel(&a, &vec![&e, 0, 3]).is_err());
}

#[test]
fn inactive_meridian_preserves_earned_rewards_and_stops_new_links() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Nova");
    let b = user(&c, "Vega");
    let third = user(&c, "Atlas");
    create(&c, &a, "Lunar", true);
    c.request_mentor(&a, &b);
    c.answer_mentor(&b, &a, &1, &true);
    c.request_mentor(&third, &a);
    let mut p = c.atlas().planets.get(7).unwrap();
    p.active = false;
    p.version += 1;
    c.configure_planet(&p);
    assert!(!c.atlas().quests.first().unwrap().active);
    create(&c, &b, "Solar", true);
    assert!(c.status(&b).unwrap().earned.is_empty());
    assert!(c.try_request_mentor(&b, &third).is_err());
    assert!(c.try_answer_mentor(&a, &third, &1, &true).is_err());
    c.cancel_mentor(&third, &a, &1);
    c.end_mentorship(&a, &a, &b, &1);
    c.travel(&a, &vec![&e, 0, 3, 7]);
    c.claim_xp(&a, &1);
    c.claim_xp(&a, &15);
    assert_eq!(c.player(&a).unwrap().xp, 100);
}

#[test]
fn mentors_require_mutual_consent_and_only_pay_the_learner_once_on_meridian() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Learner");
    let b = user(&c, "Teacher");
    let stranger = user(&c, "Other");
    let guild = create(&c, &a, "Lunar", true);
    create(&c, &b, "Solar", false);
    assert!(c.try_request_mentor(&a, &a).is_err());
    assert!(c.try_request_mentor(&a, &Address::generate(&e)).is_err());
    assert!(c.mock_auths(&[]).try_request_mentor(&a, &b).is_err());
    c.request_mentor(&a, &b);
    assert!(c.try_request_mentor(&a, &b).is_err());
    assert!(c.try_request_mentor(&b, &a).is_err());
    assert!(c.try_answer_mentor(&stranger, &a, &1, &true).is_err());
    assert!(
        c.mock_auths(&[])
            .try_answer_mentor(&b, &a, &1, &true)
            .is_err()
    );
    c.answer_mentor(&b, &a, &1, &false);
    c.request_mentor(&a, &b);
    c.cancel_mentor(&a, &b, &2);
    c.request_mentor(&a, &b);
    assert!(c.try_answer_mentor(&b, &a, &2, &true).is_err());
    assert!(c.try_claim_xp(&a, &15).is_err());
    assert_eq!(c.status(&a).unwrap().earned.len(), 1);
    c.answer_mentor(&b, &a, &3, &true);
    assert!(c.try_answer_mentor(&b, &a, &3, &false).is_err());
    assert!(c.try_cancel_mentor(&a, &b, &3).is_err());
    assert!(c.try_end_mentorship(&stranger, &a, &b, &3).is_err());
    assert_eq!(c.status(&b).unwrap().earned.len(), 1);
    c.leave(&a, &guild);
    assert!(c.mentors(&a).first().unwrap().active);
    assert_eq!(c.try_claim_xp(&a, &15), Err(Ok(Error::ClaimPlanet.into())));
    c.end_mentorship(&b, &a, &b, &3);
    assert!(c.mentors(&a).is_empty());
    c.travel(&a, &vec![&e, 0, 3, 7]);
    c.claim_xp(&a, &15);
    assert_eq!(c.player(&a).unwrap().xp, 50);
    c.request_mentor(&a, &b);
    c.answer_mentor(&b, &a, &4, &true);
    assert!(c.try_end_mentorship(&b, &a, &b, &3).is_err());
    c.end_mentorship(&a, &a, &b, &4);
    assert_eq!(c.try_claim_xp(&a, &15), Err(Ok(Error::Claimed.into())));
    assert_eq!(c.status(&a).unwrap().earned.len(), 2); // M01 and G02
}

#[test]
fn mentor_slots_are_bounded_and_stale_answers_cannot_overwrite_links() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Scout");
    let mentors = ["Vega", "Nova", "Atlas", "Sol"].map(|name| user(&c, name));
    for m in &mentors[..3] {
        c.request_mentor(&a, m);
    }
    assert_eq!(
        c.try_request_mentor(&a, &mentors[3]),
        Err(Ok(Error::MentorLimit.into()))
    );
    for (i, m) in mentors[..3].iter().enumerate() {
        c.answer_mentor(m, &a, &(i as u32 + 1), &true);
    }
    assert_eq!(c.mentors(&a).len(), 3);
    assert!(c.try_request_mentor(&a, &mentors[3]).is_err());
    c.end_mentorship(&a, &a, &mentors[1], &2);
    c.request_mentor(&a, &mentors[3]);
    c.answer_mentor(&mentors[3], &a, &4, &true);
    assert_eq!(c.status(&a).unwrap().earned.len(), 1);
    assert!(c.mentors(&a).iter().all(|l| l.active));
    e.as_contract(&id, || {
        let mut book = mentorship::book(&e, &a);
        book.serial = u32::MAX;
        book.links = Vec::new(&e);
        put(&e, &Key::Mentors(a.clone()), &book);
    });
    assert_eq!(
        c.try_request_mentor(&a, &mentors[1]),
        Err(Ok(Error::Overflow.into()))
    );
}

#[test]
fn pending_guild_awards_move_to_meridian_without_reissuing_historical_claims() {
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Pending");
    let b = user(&c, "Claimed");
    e.as_contract(&id, || {
        let mut rule = quests::read(&e, 1);
        rule.home = 0;
        rule.xp = 75;
        let award = Award {
            rule,
            at: 123,
            evidence: 42,
        };
        put(&e, &Key::Earned(a.clone(), 1), &award);
        put(&e, &Key::Claim(b.clone(), 1), &award);
    });
    let old = c.status(&b).unwrap().claimed.first().unwrap();
    assert_eq!(old.rule.home, 0);
    assert_eq!(c.try_claim_xp(&b, &1), Err(Ok(Error::Claimed.into())));
    assert_eq!(c.try_claim_xp(&a, &1), Err(Ok(Error::ClaimPlanet.into())));
    let pending = c.status(&a).unwrap().earned.first().unwrap();
    assert_eq!(
        (
            pending.rule.home,
            pending.rule.xp,
            pending.evidence,
            pending.at
        ),
        (7, 75, 42, 123)
    );
    c.travel(&a, &vec![&e, 0, 6, 7]);
    c.claim_xp(&a, &1);
    assert_eq!(c.player(&a).unwrap().xp, 75);
    assert!(c.try_claim_xp(&a, &1).is_err());
}

#[test]
fn maintenance_extends_expiring_progress() {
    use soroban_sdk::testutils::storage::Persistent as _;
    let (e, id, _, r) = setup();
    let c = free(&e, &id, &r);
    let a = user(&c, "Keeper");
    c.travel(&a, &vec![&e, 0, 1]);
    c.travel(&a, &vec![&e, 1, 0]);
    c.claim_xp(&a, &2);
    let key = Key::Claim(a.clone(), 2);
    let ttl = || e.as_contract(&id, || e.storage().persistent().get_ttl(&key));
    let start = ttl();
    e.ledger()
        .set_sequence_number(e.ledger().sequence() + start / 2 + 1);
    assert!(ttl() < start / 2 + 1);
    c.renew(&vec![&e, key.clone()]);
    assert_eq!(ttl(), start);
    assert!(c.try_claim_xp(&a, &2).is_err());
    assert_eq!(c.player(&a).unwrap().xp, 50);
}
