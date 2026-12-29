use crate::{galaxy, players, state::*};
use soroban_sdk::{Address, Env, String, assert_with_error, contracttype};

pub mod blend;
pub mod soroban;

const EXTERNAL: u32 = 4;
const WORLDS: u32 = 5;
const MEDIUM: u32 = 6;
pub const ALL_PLANETS: u32 = 7;
pub const MERIDIAN: u32 = 7;
pub const MENTOR: u32 = 15; // ID 14 remains reserved for retired B07.

#[contracttype]
#[derive(Clone)]
pub enum Objective {
    Guild,
    Visits(u32),
    External,
    Worlds,
    Medium,
    AllPlanets,
    BlendSupply,
    BlendUsdc,
    BlendDiversity,
    BlendWithdrawal,
    BlendCollateral,
    BlendBorrow,
    BlendDebtFree, // Retained to decode B07 awards from release 2.
    Mentorship,
    Deployment,
    Invocation,
    Upgrade,
    Swap,
    Liquidity,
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
    add_all_planets(e);
}

// Keep the lifetime exploration reward fixed, including for pre-upgrade explorers.
pub fn add_all_planets(e: &Env) {
    let key = Key::Quest(ALL_PLANETS);
    assert_with_error!(e, !e.storage().persistent().has(&key), Error::Version);
    let rule = Quest {
        id: ALL_PLANETS,
        name: String::from_str(e, "Visit all planets"),
        description: String::from_str(e, "Land on every planet. Genesis counts when you register."),
        home: 0,
        version: 1,
        objective: Objective::AllPlanets,
        min_level: 1,
        difficulty: 2,
        xp: 100,
        energy: 0,
        active: true,
    };
    put(e, &key, &rule);
}
pub fn mentor_rule(e: &Env, active: bool) -> Quest {
    Quest {
        id: MENTOR,
        name: String::from_str(e, "Find your mentor"),
        description: String::from_str(
            e,
            "Ask a Lumonaut to be your mentor. Your first accepted request earns this reward.",
        ),
        home: MERIDIAN,
        version: 1,
        objective: Objective::Mentorship,
        difficulty: 1,
        min_level: 1,
        xp: 50,
        energy: 0,
        active,
    }
}
fn guild_home(e: &Env) -> u32 {
    // Keep old maps playable until Meridian is appended.
    if e.storage().persistent().has(&Key::Planet(MERIDIAN)) {
        MERIDIAN
    } else {
        0
    }
}
pub fn read(e: &Env, id: u32) -> Quest {
    let mut q: Quest = need(e, &Key::Quest(id));
    if id == 1 {
        q.home = guild_home(e);
        q.active &= galaxy::planet(e, q.home).active;
    }
    // Fixed Testnet milestones supersede dormant rules on existing games too.
    if matches!(id, EXTERNAL | WORLDS | MEDIUM) && blend::testnet(e) {
        q.version = 2;
        q.active = true;
        q.xp = match id {
            WORLDS => 150,
            MEDIUM => 300,
            _ => 50,
        };
        q.energy = 0;
        if id == EXTERNAL {
            q.version = 3;
            q.description = String::from_str(
                e,
                "Claim a Blend, Soroswap or Aquarius reward, then return to Genesis. Past Blend claims count.",
            );
        }
    }
    q
}
pub fn configure(e: &Env, id: u32, expected: u32, active: bool, xp: u32, energy: u32) {
    let old = read(e, id);
    assert_with_error!(e, old.version == expected, Error::Version);
    assert_with_error!(e, id <= 3 && xp > 0 && energy <= 100, Error::Config);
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
// Schema 1 stored each first landing, but had no G07 entitlement. Check just
// this player's pre-upgrade map (at most 24 planets), never the player registry.
fn legacy_exploration(e: &Env, a: &Address) -> Option<Award> {
    let (size, at): (u32, u64) = e.storage().instance().get(&Key::AtlasAtMigration)?;
    let evidence = (1u32 << size) - 1;
    if galaxy::location(e, a).visited & evidence != evidence {
        return None;
    }
    for id in 0..size {
        let landed: u64 = need(e, &Key::Visit(a.clone(), id));
        if landed > at {
            return None;
        }
    }
    Some(Award {
        rule: read(e, ALL_PLANETS),
        evidence,
        at,
    })
}

// Counts are updated once per permanent claim, using the original award's
// home and difficulty. Check them on demand so neither a new level nor a
// migration is needed for existing players. The claim freezes the evidence.
fn milestone(e: &Env, a: &Address, id: u32) -> Option<Award> {
    let rule = read(e, id);
    if !rule.active || players::level(players::read(e, a).xp) < rule.min_level {
        return None;
    }
    let mut c = counts(e, a);
    // Release 2 included retired B07 in its lifetime counter. Leave the
    // stored count, XP and profile history intact.
    if id == MEDIUM
        && c.medium >= 5
        && let Some(old) = get::<Award>(e, &Key::Claim(a.clone(), blend::RETIRED_DEBT_FREE))
        && old.rule.difficulty == 2
    {
        c.medium -= 1;
    }
    progress(&c, &rule).then(|| Award {
        rule,
        evidence: if id == MEDIUM { c.medium } else { c.homes },
        at: e.ledger().timestamp(),
    })
}

// The caller checks the permanent claim record before looking for a reward.
pub fn pending(e: &Env, a: &Address, id: u32) -> Option<Award> {
    if id == EXTERNAL && blend::testnet(e) {
        // Only permanent protocol claims qualify, including earlier Blend rewards.
        let first = blend::IDS
            .into_iter()
            .chain(soroban::DEX_IDS)
            .filter_map(|quest| get::<Award>(e, &Key::Claim(a.clone(), quest)))
            .min_by_key(|award| award.at)?;
        return Some(Award {
            rule: read(e, EXTERNAL),
            evidence: 1 << first.rule.home,
            at: first.at,
        });
    }
    // Relocate pending G01 to M01 without changing its ID, evidence, XP or
    // cost. Existing claims retain their original location and block replays.
    get::<Award>(e, &Key::Earned(a.clone(), id))
        .map(|mut award| {
            if id == 1 {
                award.rule.home = guild_home(e);
            }
            award
        })
        .or_else(|| match id {
            ALL_PLANETS => legacy_exploration(e, a),
            WORLDS | MEDIUM => milestone(e, a, id),
            _ => None,
        })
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
    let mut award = Award {
        rule: q,
        evidence,
        at: e.ledger().timestamp(),
    };
    if award.rule.id == ALL_PLANETS {
        award = legacy_exploration(e, a).unwrap_or(award);
    }
    put(e, &key, &award);
    event(e, "earned", (a, award));
}
pub fn admitted(e: &Env, a: &Address, id: u32) {
    earn(e, a, read(e, 1), id)
}
pub fn mentored(e: &Env, a: &Address) {
    earn(e, a, mentor_rule(e, true), 1 << MERIDIAN)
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
    // Registration always records planet 0. Only journey destinations set the other bits.
    let visited = c.visits | 1;
    if visited == (1u32 << galaxy::graph(e).len()) - 1 {
        earn(e, a, read(e, ALL_PLANETS), visited);
    }
}
pub fn consume(e: &Env, a: &Address, id: u32) -> Award {
    let claim = Key::Claim(a.clone(), id);
    assert_with_error!(e, !e.storage().persistent().has(&claim), Error::Claimed);
    let award = if blend::IDS.contains(&id) {
        blend::award(e, a, id)
    } else {
        assert_with_error!(e, id <= ALL_PLANETS || id == MENTOR, Error::Unavailable);
        pending(e, a, id).unwrap_or_else(|| soroban_sdk::panic_with_error!(e, Error::Unavailable))
    };
    record(e, a, award)
}
pub fn record(e: &Env, a: &Address, award: Award) -> Award {
    let key = Key::Earned(a.clone(), award.rule.id);
    let claim = Key::Claim(a.clone(), award.rule.id);
    assert_with_error!(e, !e.storage().persistent().has(&claim), Error::Claimed);
    assert_with_error!(
        e,
        galaxy::location(e, a).planet == award.rule.home,
        Error::ClaimPlanet
    );
    let mut c = counts(e, a);
    c.homes |= 1 << award.rule.home;
    if award.rule.difficulty == 2 {
        c.medium += 1
    }
    put(e, &Key::Counts(a.clone()), &c);
    if e.storage().persistent().has(&key) {
        remove(e, &key);
    } else {
        // Derived entitlements and live position checks qualify during the claim.
        event(e, "earned", (a, &award));
    }
    put(e, &claim, &award);
    event(e, "claim", (a, &award));
    award
}
pub fn cumulative(e: &Env, a: &Address) {
    let c = counts(e, a);
    for id in [2, 3] {
        let q = read(e, id);
        if q.active && progress(&c, &q) {
            earn(e, a, q, c.homes);
        }
    }
}
