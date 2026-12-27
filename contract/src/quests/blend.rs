//! B01 verifies a current supply position. The caller cannot choose the pool,
//! asset, account under inspection, amount, or evidence.
use super::{Award, Objective, Quest};
use crate::{galaxy, players, state::Error};
use soroban_sdk::{
    Address, Env, Executable, IntoVal, Map, String, Symbol, Vec, assert_with_error, bytesn,
    contracttype, vec,
};

pub const ID: u32 = 8;
const HOME: u32 = 2;
const POOL: &str = "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q";
const FACTORY: &str = "CBZXXYZKUENGUY3BZMA57Z4IZSV2DFT32NDXIHCGCG76677HPWSJ73PS";
const XLM: &str = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

pub fn testnet(e: &Env) -> bool {
    e.ledger().network_id()
        == bytesn!(
            e,
            0xcee0302d59844d32bdca915c8203dd44b33fbb7edc19051ea37abedf28ecd472
        )
}

// Immutable pilot terms. No stored Quest entry or admin-configured verifier.
pub fn rule(e: &Env) -> Quest {
    Quest {
        id: ID,
        name: String::from_str(e, "Blend supplier"),
        description: String::from_str(
            e,
            "Hold a positive test XLM supply in Blend’s Testnet v2.1 pool and claim on Blend.",
        ),
        home: HOME,
        version: 1,
        objective: Objective::BlendSupply,
        difficulty: 1,
        min_level: 1,
        xp: 50,
        energy: 5,
        active: galaxy::planet(e, HOME).active,
    }
}

#[contracttype]
struct Positions {
    collateral: Map<u32, i128>,
    liabilities: Map<u32, i128>,
    supply: Map<u32, i128>,
}

fn supplied(e: &Env, pool: &Address, factory: &Address, a: &Address) -> bool {
    let registered: bool = e.invoke_contract(
        factory,
        &Symbol::new(e, "is_pool"),
        vec![e, pool.into_val(e)],
    );
    if !registered {
        return false;
    }
    let reserves: Vec<Address> =
        e.invoke_contract(pool, &Symbol::new(e, "get_reserve_list"), vec![e]);
    if reserves.first() != Some(Address::from_str(e, XLM)) {
        return false;
    }
    let p: Positions = e.invoke_contract(
        pool,
        &Symbol::new(e, "get_positions"),
        vec![e, a.into_val(e)],
    );
    // Both maps hold bTokens indexed by reserve. Only the sign matters.
    p.supply.get(0).unwrap_or(0) > 0 || p.collateral.get(0).unwrap_or(0) > 0
}

#[cfg(test)]
mod tests;

pub fn award(e: &Env, a: &Address) -> Award {
    assert_with_error!(e, testnet(e), Error::Network);
    let q = rule(e);
    let player = players::read(e, a);
    assert_with_error!(
        e,
        q.active && galaxy::location(e, a).planet == HOME,
        Error::Unavailable
    );
    assert_with_error!(e, players::level(player.xp) >= q.min_level, Error::Level);
    let pool = Address::from_str(e, POOL);
    let factory = Address::from_str(e, FACTORY);
    // v2 and v2.1 share pool code. Require the exact v2.1 deployment and factory.
    assert_with_error!(
        e,
        pool.executable()
            == Some(Executable::Wasm(bytesn!(
                e,
                0xa41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e
            )))
            && factory.executable()
                == Some(Executable::Wasm(bytesn!(
                    e,
                    0x31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9
                ))),
        Error::Unavailable
    );
    assert_with_error!(e, supplied(e, &pool, &factory, a), Error::Unavailable);
    Award {
        rule: q,
        evidence: 1 << HOME,
        at: e.ledger().timestamp(),
    }
}
