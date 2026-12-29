#![no_std]
mod galaxy;
mod guilds;
mod players;
mod quests;
mod state;
use galaxy::{Location, Planet};
use guilds::Guild;
use players::Player;
use players::mentorship::{self, Change};
pub use quests::soroban::Proof;
use quests::soroban::{self, ProofContext};
use quests::{Award, Quest};
use soroban_sdk::{
    Address, BytesN, Env, String, Vec, assert_with_error, contract, contractimpl, contracttype,
};
use state::*;

#[contracttype]
#[derive(Clone)]
pub struct Status {
    pub player: Player,
    pub location: Location,
    pub level: u32,
    pub role: u32,
    pub time: u64,
    pub earned: Vec<Award>,
    pub claimed: Vec<Award>,
}
#[contracttype]
#[derive(Clone)]
pub struct Atlas {
    pub settings: Settings,
    pub planets: Vec<Planet>,
    pub paths: Vec<u32>,
    pub quests: Vec<Quest>,
}

#[contract]
pub struct Game;

#[contractimpl]
impl Game {
    pub fn __constructor(e: Env, admin: Address, recipient: Address, network: BytesN<32>) {
        assert_with_error!(&e, e.ledger().network_id() == network, Error::Network);
        assert_with_error!(
            &e,
            recipient != e.current_contract_address() && admin != e.current_contract_address(),
            Error::Config
        );
        save(
            &e,
            Settings {
                admin,
                recipient,
                network,
                fee: 500_000_000,
                revision: 0,
                successor: None,
                schema: SCHEMA,
                release: 1,
            },
        );
        galaxy::init(&e);
        quests::init(&e);
    }
    pub fn settings(e: Env) -> Settings {
        settings(&e)
    }
    // Permissionless maintenance can only increase lifetime. The caller pays rent.
    pub fn renew(e: Env, keys: Vec<Key>) {
        settings(&e);
        assert_with_error!(&e, keys.len() <= 16, Error::Invalid);
        let ttl = e.storage().max_ttl();
        e.storage().instance().extend_ttl(ttl / 2, ttl);
        let storage = e.storage().persistent();
        for key in keys {
            if storage.has(&key) {
                storage.extend_ttl(&key, ttl / 2, ttl);
            }
        }
    }
    pub fn player(e: Env, a: Address) -> Option<Player> {
        get(&e, &Key::Player(a))
    }
    pub fn memberships(e: Env, viewer: Address, subject: Address) -> (u32, u32, u32, u64) {
        settings(&e);
        let left = players::read(&e, &viewer);
        let right = players::read(&e, &subject);
        (
            left.guild,
            right.guild,
            right.generation,
            e.ledger().timestamp(),
        )
    }
    pub fn status(e: Env, a: Address) -> Option<Status> {
        settings(&e);
        let mut player: Player = get(&e, &Key::Player(a.clone()))?;
        let time = e.ledger().timestamp();
        players::refresh(&mut player, time);
        let mut earned = Vec::new(&e);
        let mut claimed = Vec::new(&e);
        for id in (1..=quests::ALL_PLANETS).chain([quests::MENTOR]) {
            if let Some(q) = get(&e, &Key::Claim(a.clone(), id)) {
                claimed.push_back(q)
            } else if let Some(q) = quests::pending(&e, &a, id) {
                earned.push_back(q)
            }
        }
        // Blend positions are verified during claims only, never on profile reads.
        if quests::blend::testnet(&e) {
            for id in quests::blend::IDS
                .into_iter()
                .chain([quests::blend::RETIRED_DEBT_FREE])
                .chain(soroban::IDS)
                .chain(soroban::DEX_IDS)
            {
                if let Some(q) = get(&e, &Key::Claim(a.clone(), id)) {
                    claimed.push_back(q);
                }
            }
        }
        Some(Status {
            location: galaxy::location(&e, &a),
            level: players::level(player.xp),
            role: guilds::role(&e, player.guild, &a),
            player,
            time,
            earned,
            claimed,
        })
    }
    pub fn atlas(e: Env) -> Atlas {
        let paths = galaxy::graph(&e);
        let mut planets = Vec::new(&e);
        for id in 0..paths.len() {
            planets.push_back(galaxy::planet(&e, id))
        }
        let mut quests = Vec::new(&e);
        for id in 1..=quests::ALL_PLANETS {
            quests.push_back(quests::read(&e, id))
        }
        if quests::blend::testnet(&e) {
            let active = planets.get(quests::blend::HOME).unwrap().active;
            for id in quests::blend::IDS {
                quests.push_back(quests::blend::rule(&e, id, active));
            }
        }
        if let Some(meridian) = planets.get(quests::MERIDIAN) {
            quests.push_back(quests::mentor_rule(&e, meridian.active));
        }
        if soroban::enabled(&e) {
            for id in soroban::IDS.into_iter().chain(soroban::DEX_IDS) {
                quests.push_back(soroban::rule(&e, id));
            }
        }
        Atlas {
            settings: settings(&e),
            planets,
            paths,
            quests,
        }
    }
    pub fn guild(e: Env, id: u32) -> Guild {
        guilds::read(&e, id)
    }
    pub fn register(e: Env, a: Address, name: String) {
        players::register(&e, &a, name);
        galaxy::start(&e, &a);
    }
    pub fn mentors(e: Env, learner: Address) -> Vec<mentorship::Link> {
        settings(&e);
        mentorship::book(&e, &learner).links
    }
    pub fn request_mentor(e: Env, a: Address, mentor: Address) {
        guard(&e, &a);
        mentorship::request(&e, &a, &mentor);
    }
    pub fn answer_mentor(e: Env, a: Address, learner: Address, request: u32, accept: bool) {
        guard(&e, &a);
        let change = if accept { Change::Accept } else { Change::Deny };
        mentorship::change(&e, &learner, &a, request, change);
        if accept {
            quests::mentored(&e, &learner);
        }
    }
    pub fn cancel_mentor(e: Env, a: Address, mentor: Address, request: u32) {
        guard(&e, &a);
        mentorship::change(&e, &a, &mentor, request, Change::Cancel);
    }
    pub fn end_mentorship(e: Env, a: Address, learner: Address, mentor: Address, request: u32) {
        guard(&e, &a);
        assert_with_error!(&e, a == learner || a == mentor, Error::Role);
        mentorship::change(&e, &learner, &mentor, request, Change::End);
    }
    pub fn travel(e: Env, a: Address, path: Vec<u32>) {
        guard(&e, &a);
        let (energy, dest) = galaxy::travel(&e, &a, &path);
        players::spend(&e, &a, energy, 0);
        quests::visit(&e, &a, dest);
    }
    pub fn claim_xp(e: Env, a: Address, id: u32) {
        guard(&e, &a);
        let award = quests::consume(&e, &a, id);
        credit(&e, &a, award);
    }
    pub fn set_verifier(e: Env, expected: u32, key: Option<Address>) {
        let s = admin(&e);
        soroban::configure(&e, &s, expected, key);
        save(&e, s);
    }
    pub fn proof_context(e: Env, a: Address) -> ProofContext {
        soroban::context(&e, &a)
    }
    pub fn claim_soroban(e: Env, a: Address, id: u32, proof: Proof, signature: BytesN<64>) {
        guard(&e, &a);
        let award = soroban::verify(&e, &a, id, proof, signature);
        credit(&e, &a, quests::record(&e, &a, award));
    }
    pub fn create_guild(
        e: Env,
        a: Address,
        name: String,
        description: String,
        open: bool,
        fee: i128,
        recipient: Address,
    ) -> u32 {
        guard(&e, &a);
        let id = guilds::create(&e, &a, name, description, open, fee, recipient);
        quests::admitted(&e, &a, id);
        id
    }
    pub fn join(e: Env, a: Address, id: u32) {
        guard(&e, &a);
        guilds::join(&e, id, &a);
        quests::admitted(&e, &a, id);
    }
    pub fn apply(e: Env, a: Address, id: u32) {
        guard(&e, &a);
        guilds::apply(&e, id, &a)
    }
    pub fn approve(e: Env, a: Address, id: u32, target: Address) {
        guard(&e, &a);
        guilds::process(&e, id, &a, &target, true);
        quests::admitted(&e, &target, id);
    }
    pub fn reject(e: Env, a: Address, id: u32, target: Address) {
        guard(&e, &a);
        guilds::process(&e, id, &a, &target, false);
    }
    pub fn withdraw_request(e: Env, a: Address, id: u32) {
        guard(&e, &a);
        guilds::process(&e, id, &a, &a, false);
    }
    pub fn change_role(e: Env, a: Address, id: u32, target: Address, moderator: bool) {
        guard(&e, &a);
        guilds::promote(&e, id, &a, &target, moderator);
    }
    pub fn remove(e: Env, a: Address, id: u32, target: Address) {
        guard(&e, &a);
        guilds::exit(&e, id, &a, &target)
    }
    pub fn leave(e: Env, a: Address, id: u32) {
        guard(&e, &a);
        guilds::exit(&e, id, &a, &a)
    }
    pub fn recruitment(e: Env, a: Address, id: u32, open: bool, description: String) {
        guard(&e, &a);
        guilds::update(&e, id, &a, open, description)
    }
    pub fn offer_leadership(e: Env, a: Address, id: u32, target: Option<Address>) {
        guard(&e, &a);
        guilds::offer(&e, id, &a, target)
    }
    pub fn accept_leadership(e: Env, a: Address, id: u32) {
        guard(&e, &a);
        guilds::accept(&e, id, &a)
    }
    pub fn configure_planet(e: Env, p: Planet) {
        let s = admin(&e);
        galaxy::configure(&e, p, false);
        save(&e, s)
    }
    pub fn edit_edges(e: Env, edges: Vec<u32>, new: Option<Planet>) {
        let s = admin(&e);
        galaxy::edit(&e, edges, new);
        save(&e, s)
    }
    pub fn configure_quest(e: Env, id: u32, expected: u32, active: bool, xp: u32, energy: u32) {
        let s = admin(&e);
        quests::configure(&e, id, expected, active, xp, energy);
        save(&e, s)
    }
    pub fn set_fee(e: Env, fee: i128, recipient: Address) {
        let mut s = admin(&e);
        assert_with_error!(
            &e,
            (0..=1_000_000_000).contains(&fee) && recipient != e.current_contract_address(),
            Error::Fee
        );
        s.fee = fee;
        s.recipient = recipient;
        save(&e, s);
    }
    pub fn offer_admin(e: Env, next: Option<Address>) {
        let mut s = admin(&e);
        assert_with_error!(
            &e,
            next.as_ref() != Some(&e.current_contract_address()),
            Error::Config
        );
        s.successor = next;
        save(&e, s)
    }
    pub fn accept_admin(e: Env) {
        let mut s = settings(&e);
        let next = s
            .successor
            .take()
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&e, Error::Unavailable));
        guard(&e, &next);
        s.admin = next;
        save(&e, s);
    }
    pub fn upgrade(e: Env, expected: u32, hash: BytesN<32>) {
        let mut s = admin(&e);
        assert_with_error!(&e, s.release == expected, Error::Version);
        s.release += 1;
        event(&e, "upgrade", (expected, s.release, s.schema, &hash));
        save(&e, s);
        e.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(hash));
    }
    // Both the bootstrap and schema 1 use the original six-quest layout.
    pub fn migrate(e: Env, from: u32) {
        let mut s = raw(&e);
        s.admin.require_auth();
        assert_with_error!(
            &e,
            s.network == e.ledger().network_id()
                && s.schema == from
                && matches!(from, 0 | 1)
                && SCHEMA == 2,
            Error::Version
        );
        quests::add_all_planets(&e);
        e.storage().instance().set(
            &Key::AtlasAtMigration,
            &(galaxy::graph(&e).len(), e.ledger().timestamp()),
        );
        s.schema = SCHEMA;
        event(&e, "migrate", (from, SCHEMA, s.release));
        save(&e, s)
    }
}
fn credit(e: &Env, a: &Address, award: Award) {
    let (guild, before, after) = players::spend(e, a, award.rule.energy, award.rule.xp);
    guilds::credit(e, guild, a, after - before);
    if after > before {
        quests::cumulative(e, a)
    }
}
#[cfg(test)]
mod tests;
