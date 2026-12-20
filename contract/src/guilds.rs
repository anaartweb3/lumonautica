use crate::{
    players::{self, level},
    state::*,
};
use soroban_sdk::{Address, Bytes, Env, String, Vec, assert_with_error, contracttype, token, vec};

pub const MEMBER: u32 = 1;
pub const MOD: u32 = 2;
pub const LEADER: u32 = 3;

#[contracttype]
#[derive(Clone)]
pub struct Guild {
    pub id: u32,
    pub name: String,
    pub description: String,
    pub open: bool,
    pub created: u64,
    pub archived: bool,
    pub leader: Address,
    pub offer: Option<Address>,
    pub members: Vec<Address>,
    pub score: u64,
}
pub fn read(e: &Env, id: u32) -> Guild {
    need(e, &Key::Guild(id))
}
fn active(e: &Env, id: u32) -> Guild {
    let g = read(e, id);
    assert_with_error!(e, !g.archived, Error::Archived);
    g
}
fn save_guild(e: &Env, g: &Guild) {
    put(e, &Key::Guild(g.id), g);
    event(
        e,
        "guild",
        (
            g.id,
            &g.name,
            g.score,
            g.members.len(),
            g.archived,
            g.open,
            &g.description,
            g.created,
        ),
    );
}
pub fn role(e: &Env, id: u32, a: &Address) -> u32 {
    get(e, &Key::Member(id, a.clone())).unwrap_or(0)
}
fn require(e: &Env, id: u32, a: &Address, min: u32) {
    assert_with_error!(
        e,
        role(e, id, a) >= min && players::read(e, a).guild == id,
        Error::Role
    );
}
fn set_role(e: &Env, g: &Guild, a: &Address, r: u32) {
    let k = Key::Member(g.id, a.clone());
    if r == 0 {
        remove(e, &k)
    } else {
        put(e, &k, &r)
    }
    event(e, "role", (a, g.id, &g.name, r));
}
fn eligible(e: &Env, g: &Guild, a: &Address, founder: bool) -> u32 {
    let p = players::read(e, a);
    assert_with_error!(e, p.guild == 0 && role(e, g.id, a) == 0, Error::Membership);
    assert_with_error!(e, g.members.len() < 50, Error::Full);
    let l = level(p.xp);
    assert_with_error!(e, founder || l >= 2, Error::Level);
    l
}
fn admit(e: &Env, mut g: Guild, a: &Address, founder: bool) {
    g.score += u64::from(eligible(e, &g, a, founder));
    g.members.push_back(a.clone());
    players::membership(e, a, g.id);
    set_role(e, &g, a, if founder { LEADER } else { MEMBER });
    remove(e, &Key::Request(g.id, a.clone()));
    event(e, "joined", (a, g.id, &g.name));
    save_guild(e, &g);
}
pub fn create(
    e: &Env,
    a: &Address,
    name: String,
    description: String,
    open: bool,
    fee: i128,
    recipient: Address,
) -> u32 {
    let s = settings(e);
    assert_with_error!(e, fee == s.fee && recipient == s.recipient, Error::Stale);
    let key = Key::GuildName(normalize(e, &name, true));
    text(e, &description, 160);
    assert_with_error!(e, !e.storage().persistent().has(&key), Error::Taken);
    let id = get::<u32>(e, &Key::LastGuild).unwrap_or(0) + 1;
    let g = Guild {
        id,
        name,
        description,
        open,
        created: e.ledger().timestamp(),
        archived: false,
        leader: a.clone(),
        offer: None,
        members: vec![e],
        score: 0,
    };
    eligible(e, &g, a, true);
    if fee > 0 {
        // Asset XDR for native XLM is the four-byte ASSET_TYPE_NATIVE discriminant.
        let sac = e
            .deployer()
            .with_stellar_asset(Bytes::from_array(e, &[0; 4]))
            .deployed_address();
        token::Client::new(e, &sac).transfer(a, &recipient, &fee);
    }
    put(e, &Key::LastGuild, &id);
    put(e, &key, &id);
    event(e, "created", (id, &g.name, a, fee, recipient));
    admit(e, g, a, true);
    id
}
pub fn join(e: &Env, id: u32, a: &Address) {
    let g = active(e, id);
    assert_with_error!(e, g.open, Error::Unavailable);
    admit(e, g, a, false);
}
pub fn apply(e: &Env, id: u32, a: &Address) {
    let g = active(e, id);
    assert_with_error!(e, !g.open, Error::Unavailable);
    eligible(e, &g, a, false);
    let generation = players::read(e, a).generation;
    let k = Key::Request(id, a.clone());
    assert_with_error!(e, get::<u32>(e, &k) != Some(generation), Error::Stale);
    put(e, &k, &generation);
    event(e, "request", (a, id, generation, true));
}
pub fn process(e: &Env, id: u32, actor: &Address, a: &Address, approve: bool) {
    let g = active(e, id);
    if actor != a || approve {
        require(e, id, actor, MOD)
    }
    let k = Key::Request(id, a.clone());
    let generation: u32 = need(e, &k);
    if approve {
        assert_with_error!(
            e,
            !g.open && players::read(e, a).generation == generation,
            Error::Stale
        );
        admit(e, g, a, false);
    } else {
        remove(e, &k)
    }
    event(e, "request", (a, id, generation, false));
}
pub fn update(e: &Env, id: u32, a: &Address, open: bool, description: String) {
    let mut g = active(e, id);
    require(e, id, a, LEADER);
    text(e, &description, 160);
    g.open = open;
    g.description = description;
    save_guild(e, &g);
}
pub fn promote(e: &Env, id: u32, a: &Address, target: &Address, moderator: bool) {
    let g = active(e, id);
    require(e, id, a, LEADER);
    assert_with_error!(
        e,
        role(e, id, target) == if moderator { MEMBER } else { MOD },
        Error::Role
    );
    set_role(e, &g, target, if moderator { MOD } else { MEMBER });
}
pub fn offer(e: &Env, id: u32, a: &Address, target: Option<Address>) {
    let mut g = active(e, id);
    require(e, id, a, LEADER);
    if let Some(t) = &target {
        require(e, id, t, MEMBER);
        assert_with_error!(e, t != a, Error::Role);
    }
    g.offer = target;
    event(e, "offer", (id, &g.offer));
    save_guild(e, &g);
}
pub fn accept(e: &Env, id: u32, a: &Address) {
    let mut g = active(e, id);
    require(e, id, a, MEMBER);
    assert_with_error!(e, g.offer.as_ref() == Some(a), Error::Stale);
    set_role(e, &g, &g.leader, MEMBER);
    set_role(e, &g, a, LEADER);
    event(e, "leader", (id, &g.name, &g.leader, a));
    g.leader = a.clone();
    g.offer = None;
    save_guild(e, &g);
}
pub fn exit(e: &Env, id: u32, a: &Address, target: &Address) {
    let mut g = active(e, id);
    require(e, id, target, MEMBER);
    if a != target {
        require(e, id, a, MOD);
        assert_with_error!(e, role(e, id, target) == MEMBER, Error::Role);
    }
    assert_with_error!(e, g.leader != *target || g.members.len() == 1, Error::Role);
    g.members
        .remove_unchecked(g.members.first_index_of(target).unwrap());
    if g.offer.as_ref() == Some(target) {
        g.offer = None
    }
    g.score -= u64::from(level(players::read(e, target).xp));
    players::membership(e, target, 0);
    set_role(e, &g, target, 0);
    event(e, "left", (target, id, &g.name, a));
    if g.members.is_empty() {
        assert_with_error!(e, g.score == 0, Error::Membership);
        g.archived = true;
        g.open = false;
        remove(e, &Key::GuildName(normalize(e, &g.name, true)));
        event(e, "archive", (id, &g.name));
    }
    save_guild(e, &g);
}
pub fn credit(e: &Env, id: u32, a: &Address, delta: u32) {
    if id != 0 && delta > 0 {
        let mut g = active(e, id);
        require(e, id, a, MEMBER);
        g.score += u64::from(delta);
        save_guild(e, &g);
    }
}
