//! Records hops on an empty table. Kicks are random and never aimed at a letter. A hop is dropped if a block ends up
//! leaning, is still moving when the time is over, or leaves the area the file can store. For the crashing pairs,
//! only crashes that clearly push both blocks off course and don't let them sink into each other are kept.
use rapier3d::prelude::*;
use rigged_core::cube::{Pose, gap};
use rigged_core::hops::Library;
use rigged_core::physics::{Kick, add_block, pose_of, table};
use rigged_core::rng::Rng;

const STEPS: usize = 16; // 960 a second
const LONGEST: usize = 230; // frames; the throw has to be over in time
const EDGE: f32 = 105.0;

/// Runs the table until every block lies still, noting each frame. `None` if one ends up leaning or takes too long.
fn record(starts: &[(Pose, Kick, usize)]) -> Option<Vec<Vec<Pose>>> {
    let mut world = table(60 * STEPS);
    let bodies: Vec<_> = starts.iter().map(|(p, _, _)| add_block(&mut world, p)).collect();
    let mut paths = vec![Vec::with_capacity(200); starts.len()];
    let released = starts.iter().map(|s| s.2).max().unwrap();
    let mut still = 0;
    for f in 0..LONGEST {
        for (i, (_, kick, at)) in starts.iter().enumerate() {
            paths[i].push(pose_of(&world, bodies[i]));
            if f == *at {
                kick.give(&mut world, bodies[i]);
            }
        }
        let calm = |b: &RigidBodyHandle| world.bodies[*b].linvel().length() < 0.05 && world.bodies[*b].angvel().length() < 0.05;
        still = if f > released && bodies.iter().all(calm) { still + 1 } else { 0 };
        if still > 3 {
            let fine = |p: &Pose| p.is_flat() && p.p[0].abs().max(p.p[2].abs()) < EDGE;
            return paths.iter().all(|p| fine(p.last().unwrap())).then_some(paths);
        }
        (0..STEPS).for_each(|_| world.step());
    }
    None
}

fn single(rng: &mut Rng, long: bool) -> (Vec<Pose>, Kick) {
    loop {
        let kick = if long { Kick::long(rng) } else { Kick::short(rng) };
        if let Some(mut p) = record(&[(Pose::flat(0.0, 0.0, 0.0), kick, 0)]) {
            return (p.remove(0), kick);
        }
    }
}

/// Two blocks from far apart that really collide in the air. Only their starting places are arranged so that they meet.
/// What the crash does to them is left to the physics.
fn pair(rng: &mut Rng) -> [Vec<Pose>; 2] {
    let apart = |a: &Pose, b: &Pose| (a.p[0] - b.p[0]).hypot(a.p[2] - b.p[2]);
    loop {
        let (a, b) = (single(rng, true), single(rng, true));
        for _ in 0..12 {
            // a moment in each flight at the same height
            let (ta, tb) = (rng.below(a.0.len()), rng.below(b.0.len()));
            let (pa, pb) = (a.0[ta].p, b.0[tb].p);
            if ta.abs_diff(tb) > 30 || pa[1] < 1.5 || (pa[1] - pb[1]).abs() > 0.6 || apart(&a.0[0], &a.0[ta]).min(apart(&b.0[0], &b.0[tb])) < 12.0 {
                continue;
            }
            let from = |p: [f32; 3], rng: &mut Rng| Pose::flat(-p[0] + rng.range(-0.3, 0.3), -p[2] + rng.range(-0.3, 0.3), 0.0);
            let (sa, sb) = (from(pa, rng), from(pb, rng));
            if apart(&sa, &sb) < 3.0 || [sa, sb].iter().any(|s| s.p[0].abs().max(s.p[2].abs()) > EDGE) {
                continue;
            }
            let Some(p) = record(&[(sa, a.1, tb.saturating_sub(ta)), (sb, b.1, ta.saturating_sub(tb))]) else { continue };
            let [pa, pb]: [Vec<Pose>; 2] = p.try_into().unwrap();
            // the physics lets fast blocks sink into each other for a moment; keep only crashes where nobody could see it
            let deepest = pa.windows(2).zip(pb.windows(2)).flat_map(|(x, y)| (0..8).map(move |k| gap(&x[0].mix(&x[1], k as f32 / 8.0), &y[0].mix(&y[1], k as f32 / 8.0)))).fold(f32::MAX, f32::min);
            if deepest < -0.04 {
                continue;
            }
            let crashed = pa.iter().zip(&pb).any(|(x, y)| x.p[1] > 1.2 && gap(x, y) < 0.3);
            // pushed clearly off the course each would have flown alone
            let moved = |p: &[Pose], alone: &[Pose], s: &Pose| {
                let (end, was) = (p.last().unwrap(), alone.last().unwrap());
                (end.p[0] - s.p[0] - was.p[0]).hypot(end.p[2] - s.p[2] - was.p[2]) > 0.5
            };
            let ends = apart(pa.last().unwrap(), pb.last().unwrap());
            if crashed && (1.45..45.0).contains(&ends) && moved(&pa, &a.0, &sa) && moved(&pb, &b.0, &sb) {
                return [pa, pb];
            }
        }
    }
}

/// Each recording has its own seed, so the result does not depend on how many threads share the work.
fn many<T: Send>(n: usize, seed: u64, make: impl Fn(&mut Rng) -> T + Sync) -> Vec<T> {
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get().saturating_sub(2).max(1));
    let mut slots: Vec<Option<T>> = (0..n).map(|_| None).collect();
    std::thread::scope(|s| {
        for (c, chunk) in slots.chunks_mut(n.div_ceil(threads).max(1)).enumerate() {
            let make = &make;
            s.spawn(move || {
                for (i, slot) in chunk.iter_mut().enumerate() {
                    let index = (c * n.div_ceil(threads).max(1) + i) as u64;
                    *slot = Some(make(&mut Rng::new((seed << 32) + index * 0x1_0001)));
                }
            });
        }
    });
    slots.into_iter().map(Option::unwrap).collect()
}

pub fn library(short: usize, long: usize, pairs: usize, seed: u64) -> Library {
    let short = many(short, seed * 3 + 1, |r| single(r, false).0);
    let long = many(long, seed * 3 + 2, |r| single(r, true).0);
    let pairs = many(pairs, seed * 3 + 3, pair);
    Library::new(&short, &long, &pairs)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_seed_records_the_same_file() {
        let a = library(20, 5, 5, 1).pack();
        assert_eq!(a, library(20, 5, 5, 1).pack());
        assert_ne!(a, library(20, 5, 5, 2).pack());
    }

    #[test]
    fn pairs_really_collide_and_land_flat() {
        let lib = library(1, 1, 40, 3);
        for i in 0..lib.pairs {
            let [a, b] = lib.pair(i);
            let n = lib.frames(a);
            assert_eq!(n, lib.frames(b));
            assert!(lib.frame(a, n - 1).is_flat() && lib.frame(b, n - 1).is_flat());
            let closest = (0..n).map(|f| gap(&lib.frame(a, f), &lib.frame(b, f))).fold(f32::MAX, f32::min);
            assert!((-0.1..0.35).contains(&closest), "{closest}");
        }
    }
}
