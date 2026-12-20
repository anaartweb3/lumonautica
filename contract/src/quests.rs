use crate::{players, state::*};
use soroban_sdk::{Address, Env, String, assert_with_error, contracttype};

#[contracttype]
#[derive(Clone)]
pub enum Objective {
    Guild,
    Visits(u32),
    External,
    Worlds,
    Medium,
}
#[contracttype]
#[derive(Clone)]
pub struct Quest {
    pub id: u32,
    pub name: String,
    pub description: String,
    pub home: u32,
    pub version: u32,
    pub objective: Objective,
    pub difficulty: u32,
    pub min_level: u32,
    pub xp: u32,
    pub energy: u32,
    pub active: bool,
}
#[contracttype]
#[derive(Clone)]
pub struct Award {
    pub rule: Quest,
    pub evidence: u32,
    pub at: u64,
}
#[contracttype]
#[derive(Clone, Default)]
pub struct Counts {
    pub visits: u32,
    pub homes: u32,
    pub medium: u32,
}

pub fn init(e: &Env) {
    for (i, (name, description, objective, min_level, difficulty, xp)) in [
        (
            "Create or join a guild",
            "Create a guild or be admitted to one.",
            Objective::Guild,
            1,
            1,
            50,
        ),
        (
            "Visit your first external planet",
            "Arrive at any planet beyond Genesis.",
            Objective::Visits(1),
            1,
            1,
            50,
        ),
        (
            "Visit five different planets",
            "Finish journeys at five distinct planets beyond Genesis.",
            Objective::Visits(5),
            1,
            1,
            50,
        ),
        (
            "Complete your first external DApp quest",
            "Requires a verified DApp integration.",
            Objective::External,
            1,
            1,
            50,
        ),
        (
            "Complete quests on three different planets",
            "Claim on Genesis and two other quest worlds.",
            Objective::Worlds,
            3,
            2,
            150,
        ),
        (
            "Complete five medium quests",
            "Claim five different medium quests.",
            Objective::Medium,
            5,
            3,
            300,
        ),
    ]
    .into_iter()
    .enumerate()
    {
        let id = i as u32 + 1;
        let q = Quest {
            id,
            name: String::from_str(e, name),
            description: String::from_str(e, description),
            home: 0,
            version: 1,
            objective,
            min_level,
            difficulty,
            xp,
            energy: 0,
            active: id <= 3,
        };
        put(e, &Key::Quest(id), &q);
    }
}
pub fn read(e: &Env, id: u32) -> Quest {
    need(e, &Key::Quest(id))
}
pub fn configure(e: &Env, id: u32, expected: u32, active: bool, xp: u32, energy: u32) {
    let old = read(e, id);
    assert_with_error!(e, old.version == expected, Error::Version);
    assert_with_error!(
        e,
        xp > 0 && energy <= 100 && (!active || id <= 3),
        Error::Config
    );
    // Keep the five-stop route possible without guild membership or a refill.
    if id == 2 || id == 3 {
        let other = read(e, 5 - id);
        assert_with_error!(
            e,
            active && u64::from(xp) + u64::from(other.xp) >= 100 && energy + other.energy <= 70,
            Error::Config
        );
    }
    let q = Quest {
        version: expected + 1,
        active,
        xp,
        energy,
        ..old.clone()
    };
    put(e, &Key::Quest(id), &q);
    event(e, "quest", (old, q));
}
pub fn counts(e: &Env, a: &Address) -> Counts {
    get(e, &Key::Counts(a.clone())).unwrap_or_default()
}
pub fn progress(c: &Counts, q: &Quest) -> bool {
    match q.objective {
        Objective::Visits(n) => c.visits.count_ones() >= n,
        Objective::Worlds => c.homes & 1 != 0 && c.homes.count_ones() >= 3,
        Objective::Medium => c.medium >= 5,
        _ => false,
    }
}
fn earn(e: &Env, a: &Address, q: Quest, evidence: u32) {
    let key = Key::Earned(a.clone(), q.id);
    if !q.active
        || e.storage().persistent().has(&key)
        || e.storage().persistent().has(&Key::Claim(a.clone(), q.id))
    {
        return;
    }
    if players::level(players::read(e, a).xp) < q.min_level {
        return;
    }
    let award = Award {
        rule: q,
        evidence,
        at: e.ledger().timestamp(),
    };
    put(e, &key, &award);
    event(e, "earned", (a, award));
}
pub fn admitted(e: &Env, a: &Address, id: u32) {
    earn(e, a, read(e, 1), id)
}
pub fn visit(e: &Env, a: &Address, id: u32) {
    if id == 0 {
        return;
    }
    let mut c = counts(e, a);
    c.visits |= 1 << id;
    put(e, &Key::Counts(a.clone()), &c);
    for n in 2..=3 {
        let q = read(e, n);
        if progress(&c, &q) {
            earn(e, a, q, c.visits);
        }
    }
}
pub fn consume(e: &Env, a: &Address, id: u32) -> Award {
    let key = Key::Earned(a.clone(), id);
    let claim = Key::Claim(a.clone(), id);
    assert_with_error!(e, !e.storage().persistent().has(&claim), Error::Claimed);
    let award: Award =
        get(e, &key).unwrap_or_else(|| soroban_sdk::panic_with_error!(e, Error::Unavailable));
    let mut c = counts(e, a);
    c.homes |= 1 << award.rule.home;
    if award.rule.difficulty == 2 {
        c.medium += 1
    }
    put(e, &Key::Counts(a.clone()), &c);
    remove(e, &key);
    put(e, &claim, &award);
    event(e, "claim", (a, &award));
    award
}
pub fn cumulative(e: &Env, a: &Address) {
    let c = counts(e, a);
    for id in [2, 3, 5, 6] {
        let q = read(e, id);
        if q.active && progress(&c, &q) {
            earn(e, a, q, c.homes);
        }
    }
}
