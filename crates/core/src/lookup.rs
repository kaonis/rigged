//! Finds recorded hops that end where a letter needs a block.
//!
//! A resting cube looks the same after a quarter turn, and a mirrored throw is just as real as the original.
//! So every short hop gives 8 landing points for free. They are sorted into small square cells once,
//! and a search then only has to look into the few cells around the wanted point.
use crate::hops::Library;
use std::f32::consts::FRAC_PI_2;

/// Side of a cell, in blocks.
const CELL: f32 = 0.25;

/// One way to use a hop: its number, mirrored or not, and how many quarter turns.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Use {
    pub hop: u32,
    pub mirror: bool,
    pub quarters: u8,
}

impl Use {
    pub fn angle(&self) -> f32 {
        self.quarters as f32 * FRAC_PI_2
    }
}

pub struct Lookup {
    /// Cells per side; the grid is centred on the block that jumps.
    side: usize,
    /// `items[first[c]..first[c + 1]]` are the landing points in cell c.
    first: Vec<u32>,
    items: Vec<([f32; 2], Use)>,
}

impl Lookup {
    pub fn new(lib: &Library) -> Self {
        let mut all = Vec::with_capacity(lib.short * 8);
        for hop in 0..lib.short as u32 {
            let [ex, ez] = lib.end(hop);
            for mirror in [false, true] {
                let (mut x, mut z) = (if mirror { -ex } else { ex }, ez);
                for quarters in 0..4 {
                    all.push(([x, z], Use { hop, mirror, quarters }));
                    (x, z) = (z, -x);
                }
            }
        }
        let far = all.iter().fold(0.0f32, |m, (p, _)| m.max(p[0].abs()).max(p[1].abs()));
        let side = 2 * (far / CELL).ceil() as usize + 2;
        let mut lookup = Lookup { side, first: vec![0; side * side + 1], items: Vec::with_capacity(all.len()) };
        all.sort_by_key(|(p, u)| (lookup.cell(p[0], p[1]), *u));
        for (p, u) in all {
            let c = lookup.cell(p[0], p[1]);
            lookup.first[c + 1] += 1;
            lookup.items.push((p, u));
        }
        for c in 0..side * side {
            lookup.first[c + 1] += lookup.first[c];
        }
        lookup
    }

    fn line(&self, v: f32) -> usize {
        ((v / CELL).floor() + (self.side / 2) as f32).clamp(0.0, (self.side - 1) as f32) as usize
    }
    fn cell(&self, x: f32, z: f32) -> usize {
        self.line(z) * self.side + self.line(x)
    }

    /// Puts into `out` every hop that lands within `reach` of (dx, dz), as seen from the block that jumps.
    pub fn near(&self, dx: f32, dz: f32, reach: f32, out: &mut Vec<Use>) {
        out.clear();
        for row in self.line(dz - reach)..=self.line(dz + reach) {
            let from = self.first[row * self.side + self.line(dx - reach)] as usize;
            let to = self.first[row * self.side + self.line(dx + reach) + 1] as usize;
            for ([x, z], u) in &self.items[from..to] {
                if (x - dx).powi(2) + (z - dz).powi(2) <= reach * reach {
                    out.push(*u);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hops::{Lay, tests::sample, turned};
    use crate::rng::Rng;

    #[test]
    fn finds_exactly_what_a_full_search_finds() {
        let lib = sample(400, 2);
        let (lookup, mut rng, mut got, mut hits) = (Lookup::new(&lib), Rng::new(1), vec![], 0);
        for _ in 0..200 {
            let (dx, dz, reach) = (rng.range(-12.0, 12.0), rng.range(-12.0, 12.0), rng.range(0.05, 0.9));
            let mut want = vec![];
            for hop in 0..lib.short as u32 {
                for mirror in [false, true] {
                    for quarters in 0..4 {
                        let u = Use { hop, mirror, quarters };
                        let [x, z] = turned(&Lay { hop, mirror, angle: u.angle(), ..Default::default() }, lib.end(hop));
                        if (x - dx).powi(2) + (z - dz).powi(2) <= reach * reach {
                            want.push(u);
                        }
                    }
                }
            }
            lookup.near(dx, dz, reach, &mut got);
            got.sort();
            assert_eq!(got, want);
            hits += got.len();
        }
        assert!(hits > 200, "the test should find something: {hits}");
    }
}
