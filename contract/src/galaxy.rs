use crate::state::*;
use soroban_sdk::{Address, Env, String, Vec, assert_with_error, contracttype, vec};

#[contracttype]
#[derive(Clone)]
pub struct Planet {
    pub id: u32,
    pub name: String,
    pub description: String,
    pub url: String,
    pub active: bool,
    pub version: u32,
    pub art: u32,
}
#[contracttype]
#[derive(Clone)]
pub struct Location {
    pub planet: u32,
    pub visited: u32,
}

const SEED: [(&str, &str, &str); 11] = [
    (
        "Genesis",
        "Home port of the Lumonauts. Begin your first exploration here.",
        "",
    ),
    (
        "Soroswap",
        "A volcanic world representing the Stellar swap aggregator.",
        "https://soroswap.finance",
    ),
    (
        "Blend",
        "A ringed giant representing the lending protocol on Stellar.",
        "https://blend.capital",
    ),
    (
        "Aquarius",
        "A water world representing the decentralized exchange on Stellar.",
        "https://aqua.network",
    ),
    (
        "XOXNO",
        "A glacial frontier representing the Stellar money market.",
        "https://xoxno.com",
    ),
    (
        "Reflx",
        "An uncharted world at the edge of the constellation.",
        "",
    ),
    (
        "Soroban",
        "The technical heart of the galaxy. Engineers build and test Stellar smart contracts beneath a lattice of electric blue light.",
        "",
    ),
    (
        "Meridian",
        "The diplomatic hub of the galaxy. Delegates from distant worlds gather in golden cities along the equator.",
        "",
    ),
    (
        "Curve",
        "Rainbow currents weave through deep blue seas. This world is home to Curve Finance on Stellar, where StableSwap connects pools of closely priced assets.",
        "https://defillama.com/protocol/curve-stellar",
    ),
    (
        "Reflector",
        "Mirrors of silver ice catch signals from distant markets. Reflector is a decentralized oracle that supplies price feeds to Stellar smart contracts.",
        "https://reflector.network",
    ),
    (
        "Thruput",
        "Streams of light race along parallel tracks. Stellar Project Thruput explores how to process many transactions at once on a separate experimental network.",
        "https://www.thruput.network",
    ),
];
pub fn init(e: &Env) {
    for (i, (name, desc, url)) in SEED.iter().enumerate() {
        let id = i as u32;
        let p = Planet {
            id,
            name: String::from_str(e, name),
            description: String::from_str(e, desc),
            url: String::from_str(e, url),
            active: true,
            version: 1,
            art: id,
        };
        put(e, &Key::Planet(id), &p);
    }
    // Reflector (9) links XOXNO and Reflx. Thruput (10) links Soroswap and Soroban.
    put(
        e,
        &Key::Graph,
        &vec![e, 74u32, 1029, 266, 181, 776, 520, 1153, 72, 20, 48, 66],
    );
}
pub fn graph(e: &Env) -> Vec<u32> {
    need(e, &Key::Graph)
}
pub fn planet(e: &Env, id: u32) -> Planet {
    need(e, &Key::Planet(id))
}
pub fn location(e: &Env, a: &Address) -> Location {
    need(e, &Key::Position(a.clone()))
}
pub fn start(e: &Env, a: &Address) {
    put(
        e,
        &Key::Position(a.clone()),
        &Location {
            planet: 0,
            visited: 1,
        },
    );
    put(e, &Key::Visit(a.clone(), 0), &e.ledger().timestamp());
    event(e, "visit", (a, 0u32));
}
pub fn edit(e: &Env, edges: Vec<u32>, new: Option<Planet>) {
    let old = graph(e);
    let n = edges.len();
    assert_with_error!(
        e,
        n == old.len() + u32::from(new.is_some()) && n <= 24,
        Error::Config
    );
    if let Some(p) = new {
        // First-visit timestamps cannot distinguish two transactions in one ledger.
        // Keep the migration map fixed until its timestamp has passed.
        if let Some((_, at)) = e
            .storage()
            .instance()
            .get::<_, (u32, u64)>(&Key::AtlasAtMigration)
        {
            assert_with_error!(e, e.ledger().timestamp() > at, Error::Version);
        }
        assert_with_error!(e, p.id == old.len() && p.version == 1, Error::Config);
        configure(e, p, true);
    }
    let mut reached = 1u32;
    let mut pending = 1u32;
    while pending != 0 {
        let i = pending.trailing_zeros();
        pending &= pending - 1;
        let row = edges.get_unchecked(i);
        assert_with_error!(
            e,
            row < (1 << n) && row & (1 << i) == 0 && row.count_ones() <= 8,
            Error::Route
        );
        let mut bits = row;
        while bits != 0 {
            assert_with_error!(
                e,
                edges.get_unchecked(bits.trailing_zeros()) & (1 << i) != 0,
                Error::Route
            );
            bits &= bits - 1;
        }
        pending |= row & !reached;
        reached |= row;
    }
    assert_with_error!(e, reached == (1 << n) - 1, Error::Disconnected);
    put(e, &Key::Graph, &edges);
    event(e, "edges", (old, edges));
}
pub fn configure(e: &Env, p: Planet, new: bool) {
    let old: Option<Planet> = get(e, &Key::Planet(p.id));
    assert_with_error!(
        e,
        if new {
            old.is_none()
        } else {
            old.as_ref().is_some_and(|o| o.version + 1 == p.version)
        },
        Error::Version
    );
    text(e, &p.name, 30);
    text(e, &p.description, 180);
    assert_with_error!(
        e,
        !p.name.is_empty() && (p.id != 0 || p.active) && (p.art as usize) < SEED.len(),
        Error::Config
    );
    let expected = SEED.get(p.id as usize).map(|s| s.2).unwrap_or("");
    assert_with_error!(
        e,
        p.url.is_empty() || p.url == String::from_str(e, expected),
        Error::Config
    );
    put(e, &Key::Planet(p.id), &p);
    event(e, "planet", (old, p));
}
pub fn travel(e: &Env, a: &Address, path: &Vec<u32>) -> (u32, u32) {
    let edges = graph(e);
    let mut loc = location(e, a);
    assert_with_error!(
        e,
        (2..=21).contains(&path.len()) && path.first() == Some(loc.planet),
        Error::Route
    );
    let origin = loc.planet;
    let mut seen = 1u32 << origin;
    for id in path.iter().skip(1) {
        assert_with_error!(
            e,
            id < edges.len()
                && seen & (1 << id) == 0
                && edges.get_unchecked(loc.planet) & (1 << id) != 0,
            Error::Route
        );
        seen |= 1 << id;
        loc.planet = id;
    }
    let fee = 5 * (path.len() - 1);
    let id = loc.planet;
    if loc.visited & (1 << id) == 0 {
        loc.visited |= 1 << id;
        put(e, &Key::Visit(a.clone(), id), &e.ledger().timestamp());
        event(e, "visit", (a, id));
    }
    put(e, &Key::Position(a.clone()), &loc);
    event(e, "travel", (a, origin, id, fee, path));
    (fee, id)
}
