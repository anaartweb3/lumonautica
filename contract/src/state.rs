use soroban_sdk::{
    Address, BytesN, Env, IntoVal, String, Symbol, TryFromVal, Val, contracterror, contracttype,
    panic_with_error,
};

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidName = 1,
    Taken = 2,
    Registered = 3,
    Missing = 4,
    Energy = 5,
    Overflow = 6,
    Route = 7,
    Disconnected = 8,
    Unavailable = 9,
    Claimed = 10,
    Level = 11,
    Membership = 12,
    Full = 13,
    Role = 14,
    Stale = 15,
    Archived = 16,
    Fee = 17,
    Config = 18,
    Version = 19,
    Network = 20,
    Invalid = 21,
    ClaimPlanet = 22,
    MentorLimit = 23,
    MentorPair = 24,
    Receipt = 25,
    EvidenceUsed = 26,
}

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Settings,
    Graph,
    LastGuild,
    Player(Address),
    Name(String),
    Position(Address),
    Visit(Address, u32),
    Planet(u32),
    Quest(u32),
    Earned(Address, u32),
    Claim(Address, u32),
    Counts(Address),
    Guild(u32),
    GuildName(String),
    Member(u32, Address),
    Request(u32, Address),
    AtlasAtMigration,
    Mentors(Address),
    Verifier,
    Deployment(Address),
    Evidence(BytesN<32>),
}
#[contracttype]
#[derive(Clone)]
pub struct Settings {
    pub admin: Address,
    pub successor: Option<Address>,
    pub recipient: Address,
    pub fee: i128,
    pub network: BytesN<32>,
    pub schema: u32,
    pub revision: u32,
    pub release: u32,
}
pub const SCHEMA: u32 = 2;
pub fn get<T: TryFromVal<Env, Val>>(e: &Env, k: &Key) -> Option<T> {
    e.storage().persistent().get(k)
}
pub fn need<T: TryFromVal<Env, Val>>(e: &Env, k: &Key) -> T {
    get(e, k).unwrap_or_else(|| panic_with_error!(e, Error::Missing))
}
pub fn put<T: IntoVal<Env, Val>>(e: &Env, k: &Key, x: &T) {
    e.storage().persistent().set(k, x);
    let ttl = e.storage().max_ttl();
    e.storage().persistent().extend_ttl(k, ttl / 2, ttl);
}
pub fn remove(e: &Env, k: &Key) {
    e.storage().persistent().remove(k)
}
pub fn raw(e: &Env) -> Settings {
    e.storage().instance().get(&Key::Settings).unwrap()
}
pub fn settings(e: &Env) -> Settings {
    let s = raw(e);
    soroban_sdk::assert_with_error!(e, s.schema == SCHEMA, Error::Version);
    soroban_sdk::assert_with_error!(e, s.network == e.ledger().network_id(), Error::Network);
    s
}
pub fn guard(e: &Env, who: &Address) {
    settings(e);
    who.require_auth();
    let ttl = e.storage().max_ttl();
    e.storage().instance().extend_ttl(ttl / 2, ttl);
}
pub fn admin(e: &Env) -> Settings {
    let s = settings(e);
    guard(e, &s.admin);
    s
}
pub fn save(e: &Env, mut s: Settings) {
    s.revision += 1;
    let old: Option<Settings> = e.storage().instance().get(&Key::Settings);
    e.storage().instance().set(&Key::Settings, &s);
    event(e, "config", (old, s));
}
// Fixed envelope for heterogeneous, replayable v1 payloads.
#[allow(deprecated)]
pub fn event<T: IntoVal<Env, Val>>(e: &Env, kind: &str, data: T) {
    e.events().publish(
        (soroban_sdk::symbol_short!("lumo_v1"), Symbol::new(e, kind)),
        data,
    );
}
pub fn text(e: &Env, value: &String, limit: u32) {
    soroban_sdk::assert_with_error!(e, value.len() <= limit, Error::Invalid);
    for b in value.to_bytes().iter() {
        soroban_sdk::assert_with_error!(
            e,
            (32..=126).contains(&b) && b != b'<' && b != b'>',
            Error::Invalid
        );
    }
}
pub fn normalize(e: &Env, value: &String, guild: bool) -> String {
    soroban_sdk::assert_with_error!(e, (3..=30).contains(&value.len()), Error::InvalidName);
    let mut buf = [0u8; 30];
    let slice = &mut buf[..value.len() as usize];
    value.copy_into_slice(slice);
    let mut space = true;
    for b in slice.iter_mut() {
        soroban_sdk::assert_with_error!(
            e,
            b.is_ascii_alphanumeric() || *b == b'_' || (guild && !space && *b == b' '),
            Error::InvalidName
        );
        space = *b == b' ';
        b.make_ascii_lowercase();
    }
    soroban_sdk::assert_with_error!(
        e,
        !space
            && !matches!(
                &*slice,
                b"admin"
                    | b"administrator"
                    | b"support"
                    | b"lumonautica"
                    | b"stellar"
                    | b"system"
                    | b"moderator"
            ),
        Error::InvalidName
    );
    String::from_bytes(e, slice)
}
