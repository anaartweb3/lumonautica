//! One bounded record per learner. Incoming requests and the reverse graph
//! are projections of the public events, never sources of authorization.
use crate::{galaxy, quests::MERIDIAN, state::*};
use soroban_sdk::{Address, Env, Vec, assert_with_error, contracttype, panic_with_error};

#[contracttype]
#[derive(Clone)]
pub struct Link {
    pub mentor: Address,
    pub request: u32,
    pub active: bool,
}

#[contracttype]
#[derive(Clone)]
pub struct Book {
    pub serial: u32,
    pub links: Vec<Link>,
}

pub fn book(e: &Env, learner: &Address) -> Book {
    get(e, &Key::Mentors(learner.clone())).unwrap_or_else(|| Book {
        serial: 0,
        links: Vec::new(e),
    })
}

pub fn request(e: &Env, learner: &Address, mentor: &Address) {
    assert_with_error!(e, learner != mentor, Error::MentorPair);
    super::read(e, learner);
    super::read(e, mentor);
    assert_with_error!(e, galaxy::planet(e, MERIDIAN).active, Error::Unavailable);
    let mut b = book(e, learner);
    assert_with_error!(e, b.links.len() < 3, Error::MentorLimit);
    assert_with_error!(
        e,
        !b.links.iter().any(|l| l.mentor == *mentor)
            && !book(e, mentor).links.iter().any(|l| l.mentor == *learner),
        Error::MentorPair
    );
    b.serial = b
        .serial
        .checked_add(1)
        .unwrap_or_else(|| panic_with_error!(e, Error::Overflow));
    b.links.push_back(Link {
        mentor: mentor.clone(),
        request: b.serial,
        active: false,
    });
    put(e, &Key::Mentors(learner.clone()), &b);
    event(e, "mentor", (learner, mentor, b.serial, 1u32));
}

pub enum Change {
    Accept,
    Deny,
    Cancel,
    End,
}

pub fn change(e: &Env, learner: &Address, mentor: &Address, request: u32, change: Change) {
    let mut b = book(e, learner);
    let (index, mut link) = b
        .links
        .iter()
        .enumerate()
        .find(|(_, l)| l.mentor == *mentor && l.request == request)
        .unwrap_or_else(|| panic_with_error!(e, Error::Stale));
    assert_with_error!(
        e,
        link.active == matches!(change, Change::End),
        Error::Stale
    );
    let accepted = matches!(change, Change::Accept);
    if accepted {
        assert_with_error!(e, galaxy::planet(e, MERIDIAN).active, Error::Unavailable);
        link.active = true;
        b.links.set(index as u32, link);
    } else {
        b.links.remove(index as u32);
    }
    // Keep the serial even when empty. A delayed approval must never apply
    // to a new request between the same two players.
    put(e, &Key::Mentors(learner.clone()), &b);
    event(
        e,
        "mentor",
        (learner, mentor, request, if accepted { 2u32 } else { 0u32 }),
    );
}
