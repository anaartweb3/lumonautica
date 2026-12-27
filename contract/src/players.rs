use crate::state::*;
use soroban_sdk::{Address, Env, String, assert_with_error, contracttype, panic_with_error};

pub mod mentorship;

#[contracttype]
#[derive(Clone)]
pub struct Player {
    pub name: String,
    pub xp: u64,
    pub energy: u32,
    pub clock: u64,
    pub guild: u32,
    pub generation: u32,
}
pub fn level(xp: u64) -> u32 {
    let (mut low, mut high) = (1u32, u32::MAX);
    while low < high {
        let mid = low + (high - low).div_ceil(2);
        let x = mid as u128;
        if 50 * x * (x - 1) <= xp as u128 {
            low = mid
        } else {
            high = mid - 1
        }
    }
    low
}
pub fn read(e: &Env, a: &Address) -> Player {
    need(e, &Key::Player(a.clone()))
}
fn write(e: &Env, a: &Address, p: &Player) {
    put(e, &Key::Player(a.clone()), p);
    event(e, "player", (a, p, level(p.xp)));
}
pub fn register(e: &Env, a: &Address, name: String) {
    guard(e, a);
    assert_with_error!(
        e,
        !e.storage().persistent().has(&Key::Player(a.clone())),
        Error::Registered
    );
    let k = Key::Name(normalize(e, &name, false));
    assert_with_error!(e, !e.storage().persistent().has(&k), Error::Taken);
    put(e, &k, a);
    let p = Player {
        name,
        xp: 0,
        energy: 100,
        clock: e.ledger().timestamp(),
        guild: 0,
        generation: 0,
    };
    write(e, a, &p);
    event(e, "register", (a, p.name));
}
pub fn refresh(p: &mut Player, now: u64) {
    let ticks = now.saturating_sub(p.clock) / 360;
    p.energy = (u64::from(p.energy) + ticks).min(100) as u32;
    if p.energy == 100 {
        p.clock = now
    } else {
        p.clock += ticks * 360
    }
}
pub fn spend(e: &Env, a: &Address, cost: u32, points: u32) -> (u32, u32, u32) {
    let mut p = read(e, a);
    refresh(&mut p, e.ledger().timestamp());
    assert_with_error!(e, p.energy >= cost, Error::Energy);
    p.energy -= cost;
    let before = level(p.xp);
    p.xp =
        p.xp.checked_add(u64::from(points))
            .unwrap_or_else(|| panic_with_error!(e, Error::Overflow));
    let after = level(p.xp);
    write(e, a, &p);
    if after > before {
        event(e, "level", (a, before, after, p.guild));
    }
    (p.guild, before, after)
}
pub fn membership(e: &Env, a: &Address, id: u32) {
    let mut p = read(e, a);
    p.guild = id;
    p.generation += 1;
    write(e, a, &p);
}
