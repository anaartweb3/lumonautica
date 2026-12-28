//! Blend quests verify current positions. The caller cannot choose the pool,
//! asset, account under inspection, amount, or evidence.
use super::{Award, Objective, Quest};
use crate::{
    galaxy, players,
    state::{Error, Key, get},
};
use soroban_sdk::{
    Address, Env, Executable, IntoVal, Map, String, Symbol, Vec, assert_with_error, bytesn,
    contracttype, vec,
};

const XLM_SUPPLY: u32 = 8;
const USDC_SUPPLY: u32 = 9;
const DIVERSITY: u32 = 10;
const WITHDRAWAL: u32 = 11;
const COLLATERAL: u32 = 12;
const BORROW: u32 = 13;
// Release 2 issued B07 awards. Reserve its ID for historical reads only.
pub const RETIRED_DEBT_FREE: u32 = 14;
pub const IDS: [u32; 6] = [
    XLM_SUPPLY,
    USDC_SUPPLY,
    DIVERSITY,
    WITHDRAWAL,
    COLLATERAL,
    BORROW,
];
pub const HOME: u32 = 2;
pub(super) const POOL: &str = "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q";
pub(super) fn pinned_pool(e: &Env, pool: &Address) -> bool {
    pool.executable()
        == Some(Executable::Wasm(bytesn!(
            e,
            0xa41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e
        )))
}
const FACTORY: &str = "CBZXXYZKUENGUY3BZMA57Z4IZSV2DFT32NDXIHCGCG76677HPWSJ73PS";
const XLM: &str = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const WETH: &str = "CAZAQB3D7KSLSNOSQKYD2V4JP5V2Y3B4RDJZRLBFCCIXDCTE3WHSY3UE";
const WBTC: &str = "CAP5AMC2OHNVREO66DFIN6DHJMPOBAJ2KCDDIMFBR7WWJH5RZBFM3UEI";
const USDC: &str = "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU";
const RESERVES: [&str; 4] = [XLM, WETH, WBTC, USDC];

pub fn testnet(e: &Env) -> bool {
    e.ledger().network_id()
        == bytesn!(
            e,
            0xcee0302d59844d32bdca915c8203dd44b33fbb7edc19051ea37abedf28ecd472
        )
}

// Immutable pilot terms. No stored Quest entry or admin-configured verifier.
pub fn rule(e: &Env, id: u32, active: bool) -> Quest {
    let (name, description, objective) = match id {
        XLM_SUPPLY => (
            "Blend supplier",
            "Hold a positive test XLM supply in Blend’s Testnet v2.1 pool and claim on Blend.",
            Objective::BlendSupply,
        ),
        USDC_SUPPLY => (
            "USDC supplier",
            "Supply test USDC in Blend’s Testnet v2.1 pool. Keep it supplied until you claim on Blend.",
            Objective::BlendUsdc,
        ),
        DIVERSITY => (
            "Diversified supplier",
            "Supply any three of XLM, USDC, wETH and wBTC at the same time in Blend’s Testnet v2.1 pool.",
            Objective::BlendDiversity,
        ),
        WITHDRAWAL => (
            "First withdrawal",
            "Claim B01 or B02, then close that XLM or USDC supply, including collateral. Withdrawing collateral with an open loan can lead to liquidation.",
            Objective::BlendWithdrawal,
        ),
        COLLATERAL => (
            "Collateral ready",
            "Hold two different assets as collateral at once in Blend’s Testnet v2.1 pool. Choose from XLM, USDC, wETH and wBTC.",
            Objective::BlendCollateral,
        ),
        BORROW => (
            "First loan",
            "Borrow a test asset in Blend v2.1. Claim B06 while the loan is open, before repayment.",
            Objective::BlendBorrow,
        ),
        _ => soroban_sdk::panic_with_error!(e, Error::Unavailable),
    };
    let medium = matches!(id, DIVERSITY | BORROW);
    Quest {
        id,
        name: String::from_str(e, name),
        description: String::from_str(e, description),
        home: HOME,
        // Keep the permanent ID so existing v1 awards cannot be claimed again.
        version: if matches!(id, WITHDRAWAL | COLLATERAL) {
            2
        } else {
            1
        },
        objective,
        difficulty: if medium { 2 } else { 1 },
        min_level: if medium { 2 } else { 1 },
        xp: if medium { 100 } else { 50 },
        energy: if medium { 10 } else { 5 },
        active,
    }
}

#[contracttype]
struct Positions {
    collateral: Map<u32, i128>,
    liabilities: Map<u32, i128>,
    supply: Map<u32, i128>,
}

fn qualifies(e: &Env, pool: &Address, factory: &Address, a: &Address, id: u32) -> bool {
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
    let p: Positions = e.invoke_contract(
        pool,
        &Symbol::new(e, "get_positions"),
        vec![e, a.into_val(e)],
    );
    // Missing or changed reserves are never proof that a balance was closed.
    let pinned = |i: u32| reserves.get(i) == Some(Address::from_str(e, RESERVES[i as usize]));
    let has =
        |i| pinned(i) && (p.supply.get(i).unwrap_or(0) > 0 || p.collateral.get(i).unwrap_or(0) > 0);
    // A prior, independently verified claim is the checkpoint. Requiring a
    // later close time also excludes opening and closing in one transaction.
    let earlier = |quest| {
        get::<Award>(e, &Key::Claim(a.clone(), quest))
            .is_some_and(|award| award.at < e.ledger().timestamp())
    };
    let closed = |i, quest| {
        pinned(i)
            && p.supply.get(i).unwrap_or(0) == 0
            && p.collateral.get(i).unwrap_or(0) == 0
            && earlier(quest)
    };
    let mut reviewed = 0..RESERVES.len() as u32;
    match id {
        XLM_SUPPLY => has(0),
        USDC_SUPPLY => has(3),
        DIVERSITY => reviewed.filter(|&i| has(i)).count() >= 3,
        // Verify a previously claimed supply has closed. Pool debt is independent.
        WITHDRAWAL => closed(0, XLM_SUPPLY) || closed(3, USDC_SUPPLY),
        COLLATERAL => {
            reviewed
                .filter(|&i| pinned(i) && p.collateral.get(i).unwrap_or(0) > 0)
                .count()
                >= 2
        }
        BORROW => reviewed.any(|i| pinned(i) && p.liabilities.get(i).unwrap_or(0) > 0),
        _ => false,
    }
}

#[cfg(test)]
mod tests;

pub fn award(e: &Env, a: &Address, id: u32) -> Award {
    assert_with_error!(e, testnet(e), Error::Network);
    let q = rule(e, id, galaxy::planet(e, HOME).active);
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
        pinned_pool(e, &pool)
            && factory.executable()
                == Some(Executable::Wasm(bytesn!(
                    e,
                    0x31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9
                ))),
        Error::Unavailable
    );
    assert_with_error!(e, qualifies(e, &pool, &factory, a, id), Error::Unavailable);
    Award {
        rule: q,
        evidence: 1 << HOME,
        at: e.ledger().timestamp(),
    }
}
