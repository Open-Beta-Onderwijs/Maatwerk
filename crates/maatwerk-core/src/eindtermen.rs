// SPDX-License-Identifier: AGPL-3.0-or-later

//! Domeinen, subdomeinen and eindtermen (M5, 1.5): `catalogue` is the shipped list of
//! examenprogramma's, `onderwerpen` the suggested onderwerpen under them; `bestand` has the files
//! of a sectie, `wijzig` the changes and reads of the commands, the others the rules.

pub mod badges;
pub mod bestand;
pub mod catalogue;
pub mod gebruik;
pub mod kopie;
pub mod leerlijn;
pub mod nummers;
pub mod onderwerpen;
pub mod wijzig;

#[cfg(test)]
pub(crate) mod testdata;
