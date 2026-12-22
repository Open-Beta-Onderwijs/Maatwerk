// SPDX-License-Identifier: AGPL-3.0-or-later

//! Vakken and secties (M3, 1.3): a sectie is the login unit and holds one or more vakken; a vak
//! is keyed by its vakcode (M3 decisions 32-35). `catalogue` is the shipped Bijlage VI, `model`
//! what `school.json` keeps of it.

pub mod catalogue;
pub(crate) mod items;
pub mod model;
