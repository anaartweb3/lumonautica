//! Test a release 5 upgrade with real Wasm, a pinned pool and public signatures.
use lumonautica::{GameClient, Proof};
use soroban_sdk::{
    Address, BytesN, Env, String,
    testutils::{Address as _, Ledger},
    vec,
};

pub(super) fn check(e: &Env, old: &[u8], new: &[u8]) {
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
    c.upgrade(&5, &new_code);
    let settings = c.settings();
    assert_eq!((settings.release, settings.schema), (6, 2));
    assert_eq!(settings.admin, admin);
    assert!(!c.proof_context(&player).active);
    let after = c.status(&player).unwrap();
    assert_eq!(after.player.xp, initial.player.xp);
    assert_eq!(after.location.visited, initial.location.visited);
    assert_eq!(after.claimed.len(), initial.claimed.len());
    c.set_verifier(&0, &Some(verifier));
    assert_eq!(c.atlas().quests.len(), 17);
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
