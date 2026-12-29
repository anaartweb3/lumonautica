//! Test upgrades with real Wasm, a pinned pool and public signatures.
use super::{DataKey, Positions};
use lumonautica::{GameClient, Proof};
use soroban_sdk::{
    Address, BytesN, Env, Map, String,
    testutils::{Address as _, Ledger},
    vec,
};

pub(super) fn check(e: &Env, old: &[u8], new: &[u8], from: u32) {
    let lines = include_str!("../../../tests/fixtures/soroban-vectors.txt");
    let address = |i| Address::from_str(e, lines.lines().nth(i).unwrap());
    let game = address(0);
    let player = address(1);
    let verifier = address(2);
    let target = address(3);
    let admin = Address::generate(e);
    let init = (&admin, &admin, e.ledger().network_id());
    e.ledger().set_sequence_number(10);
    e.ledger().set_timestamp(100);
    e.register_at(&game, old, init.clone());
    // The deployed address must actually have Wasm. Its code isn't called.
    e.register_at(&target, old, init);
    let c = GameClient::new(e, &game);
    e.mock_all_auths();
    let old_code = e.deployer().upload_contract_wasm(old);
    for release in 1..5 {
        c.upgrade(&release, &old_code);
    }
    c.register(&player, &String::from_str(e, "Pilot"));
    for (from, to) in [
        (0, 1),
        (1, 2),
        (2, 8),
        (8, 4),
        (4, 3),
        (3, 5),
        (5, 3),
        (3, 7),
        (7, 6),
        (6, 0),
    ] {
        c.travel(&player, &vec![e, from, to]);
    }
    for id in [2, 3, 7] {
        c.claim_xp(&player, &id);
    }
    c.travel(&player, &vec![e, 0, 6]);
    let initial = c.status(&player).unwrap();
    let new_code = e.deployer().upload_contract_wasm(new);
    // Public receipt vectors bind to counter 6. Collect those claims on
    // the pinned prior code before advancing the counter for later upgrades.
    c.upgrade(&5, if from >= 6 { &old_code } else { &new_code });
    let settings = c.settings();
    assert_eq!((settings.release, settings.schema), (6, 2));
    assert_eq!(settings.admin, admin);
    assert!(!c.proof_context(&player).active);
    let after = c.status(&player).unwrap();
    assert_eq!(after.player.xp, initial.player.xp);
    assert_eq!(after.location.visited, initial.location.visited);
    assert_eq!(after.claimed.len(), initial.claimed.len());
    c.set_verifier(&0, &Some(verifier));
    assert_eq!(c.atlas().quests.len(), if from == 5 { 21 } else { 17 });
    e.ledger().set_sequence_number(20);
    e.ledger().set_timestamp(120);
    for id in [17, 16, 18] {
        let proof = Proof {
            tx: BytesN::from_array(e, &[id as u8; 32]),
            target: if id == 17 {
                Address::from_str(
                    e,
                    "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q",
                )
            } else {
                target.clone()
            },
            salt: BytesN::from_array(e, &[0; 32]),
            ledger: id,
            issued: 20,
            expires: 140,
            at: 100 + u64::from(id),
        };
        let signature = |base: usize| {
            let line = lines.lines().nth(base + (id - 16) as usize).unwrap();
            BytesN::from_array(
                e,
                &core::array::from_fn(|i| u8::from_str_radix(&line[2 * i..2 * i + 2], 16).unwrap()),
            )
        };
        assert!(
            c.try_claim_soroban(&player, &id, &proof, &signature(4))
                .is_err()
        );
        c.claim_soroban(&player, &id, &proof, &signature(7));
        assert!(
            c.try_claim_soroban(&player, &id, &proof, &signature(7))
                .is_err()
        );
    }
    if from >= 6 {
        milestones(
            e,
            &c,
            &player,
            if from == 7 { &old_code } else { &new_code },
            from,
        );
        if from == 7 {
            let before = c.status(&player).unwrap();
            let key = c.proof_context(&player).verifier;
            let paths = c.atlas().paths;
            c.upgrade(&7, &new_code);
            assert!(c.try_upgrade(&7, &new_code).is_err());
            let atlas = c.atlas();
            assert_eq!((atlas.settings.release, atlas.settings.schema), (8, 2));
            assert_eq!(atlas.paths, paths);
            assert_eq!(atlas.quests.len(), 21);
            assert!(atlas.quests.iter().all(|q| q.active));
            assert_eq!(atlas.quests.iter().map(|q| q.xp).sum::<u32>(), 1800);
            assert_eq!(atlas.quests.get(3).unwrap().version, 3);
            let after = c.status(&player).unwrap();
            assert_eq!(after.player.xp, before.player.xp);
            assert_eq!(after.location.visited, before.location.visited);
            assert_eq!(after.claimed.len(), 13);
            let g04 = after.claimed.iter().find(|q| q.rule.id == 4).unwrap();
            assert_eq!(g04.rule.version, 2);
            assert!(c.try_claim_xp(&player, &4).is_err());
            let current = c.proof_context(&player).verifier;
            assert_eq!(
                (current.key, current.epoch, current.since),
                (key.key, key.epoch, key.since)
            );
            println!(
                "Release 7 to 8 retained 13 claims, G04 v2, visits, the map and verifier with all 21 quests active."
            );
        }
        return;
    }
    c.set_verifier(&1, &None);
    assert_eq!(c.atlas().quests.len(), 14);
    let final_state = c.status(&player).unwrap();
    assert_eq!(final_state.player.xp, initial.player.xp + 300);
    assert_eq!(final_state.player.energy, initial.player.energy - 30);
    assert_eq!(final_state.claimed.len(), initial.claimed.len() + 3);
    println!(
        "Release 5 to 6 verified locally. Existing visits and awards preserved, S01-S03 credited once, old signatures rejected, verifier disabled."
    );
}

fn milestones(e: &Env, c: &GameClient, player: &Address, new_code: &BytesN<32>, from: u32) {
    let pool = Address::from_str(
        e,
        "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q",
    );
    e.as_contract(&pool, || {
        e.storage().persistent().set(
            &DataKey::Positions(player.clone()),
            &Positions {
                collateral: Map::from_array(e, [(0, 100000000)]),
                liabilities: Map::from_array(e, [(2, 1)]),
                supply: Map::from_array(e, [(1, 1), (3, 1)]),
            },
        );
    });
    e.ledger().set_timestamp(40000);
    c.travel(player, &vec![e, 6, 0, 1, 2]);
    for id in [8, 9, 10, 13] {
        c.claim_xp(player, &id);
    }
    let before = c.status(player).unwrap();
    assert_eq!((before.player.xp, before.claimed.len()), (800, 10));
    assert_eq!(before.earned.iter().any(|a| a.rule.id == 5), from == 7);
    let verifier = c.proof_context(player).verifier;
    c.upgrade(&6, new_code);
    assert!(c.try_upgrade(&6, new_code).is_err());
    let atlas = c.atlas();
    assert_eq!((atlas.settings.release, atlas.settings.schema), (7, 2));
    assert_eq!(atlas.quests.len(), if from == 7 { 17 } else { 21 });
    assert!(atlas.quests.iter().all(|q| q.active));
    let ctx = c.proof_context(player);
    assert!(ctx.active);
    assert_eq!(ctx.verifier.key, verifier.key);
    assert_eq!(ctx.verifier.epoch, verifier.epoch);
    let after = c.status(player).unwrap();
    assert_eq!(after.claimed.len(), before.claimed.len());
    assert_eq!(after.player.xp, before.player.xp);
    assert_eq!(after.location.visited, before.location.visited);
    let worlds = after.earned.iter().find(|a| a.rule.id == 5).unwrap();
    assert_eq!(worlds.evidence, 1 | (1 << 2) | (1 << 6));
    assert!(c.try_claim_xp(player, &5).is_err()); // Still on Blend.
    c.travel(player, &vec![e, 2, 1, 0]);
    let energy = c.status(player).unwrap().player.energy;
    c.claim_xp(player, &5);
    assert!(c.try_claim_xp(player, &5).is_err());
    let five = c.status(player).unwrap();
    assert_eq!((five.player.xp, five.level), (950, 4));
    assert!(!five.earned.iter().any(|a| a.rule.id == 6));
    assert!(c.try_claim_xp(player, &6).is_err());
    c.claim_xp(player, &4); // Reach level 5 after the fifth Medium claim.
    let ready = c.status(player).unwrap();
    assert_eq!(
        ready
            .earned
            .iter()
            .find(|a| a.rule.id == 6)
            .unwrap()
            .evidence,
        5
    );
    c.claim_xp(player, &6);
    assert!(c.try_claim_xp(player, &6).is_err());
    let end = c.status(player).unwrap();
    assert_eq!(
        (end.player.xp, end.player.energy, end.claimed.len()),
        (1300, energy, 13)
    );
    println!(
        "Release 6 to 7 preserved the verifier and claims, credited G05 and G06 once on Genesis and enforced level 5."
    );
}
