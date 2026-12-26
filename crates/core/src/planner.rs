//! Chooses a recording for every block so that together they spell the name.
//!
//! It only ever picks recordings and decides how to lay them down (see [`Lay`]). Blocks may touch only
//! if they were recorded touching: everything else has to miss each other, checked between frames too.
//! Every spot also asks for one side of the block on top. A block on the table keeps its paint, so only recordings
//! that roll it onto the right side will do. A block from outside can be turned before anyone sees it.
use crate::cube::{Pose, Turn, direction, first_touch, side_towards, times, undo, upright};
use crate::hops::{Lay, Library, turned};
use crate::lookup::{Lookup, Use};
use crate::rng::Rng;
use crate::{BALL_R, Block, F, HIT, Hit, View, ball_y};
use std::f32::consts::{FRAC_PI_2, TAU};

/// Blocks closer than this at rest could not take off again in the next throw.
const REST: f32 = 1.45;
/// How far from its spot a block may land.
const AIM: f32 = 0.14;
/// Paths are compared in stretches of this many frames.
const STRETCH: usize = 10;
const STRETCHES: usize = F / STRETCH;
/// The throw must be over by this frame.
const OVER: usize = F - 6;

pub struct Request<'a> {
    pub blocks: &'a [Block],
    pub spots: &'a [[f32; 2]],
    /// The side that should be on top in each spot.
    pub sides: &'a [u8],
    pub hit: Hit,
    pub view: View,
    pub seed: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Was on the table and lands in a letter.
    Hop,
    /// Was on the table and leaves the picture.
    Out,
    /// Comes from outside the picture and lands in a letter.
    In,
    /// The same, but crashes into a partner on the way.
    Crash,
    /// Found no way to go, so it stays where it is.
    Stay,
}

#[derive(Clone, Copy, Debug)]
pub struct Info {
    pub kind: Kind,
    /// Which block on the table this is, if it was there before the throw.
    pub block: Option<usize>,
    /// What was done to the recording. `None` for a block that stays.
    pub lay: Option<Lay>,
    /// How the painted cube sits in the recorded one. Always whole quarter turns, and the same for the whole throw.
    pub turn: Turn,
}

#[derive(Default)]
pub struct Plan {
    pub info: Vec<Info>,
    /// `F` poses for each block, one block after the other.
    pub frames: Vec<Pose>,
    pub filled: usize,
    pub stray: usize,
}

impl Plan {
    pub fn path(&self, i: usize) -> &[Pose] {
        &self.frames[i * F..(i + 1) * F]
    }
    pub fn count(&self, kind: Kind) -> usize {
        self.info.iter().filter(|i| i.kind == kind).count()
    }
    fn score(&self) -> f32 {
        self.filled as f32 - 2.0 * self.stray as f32 + 0.05 * self.count(Kind::Crash) as f32
    }
}

pub struct Planner {
    pub lib: Library,
    lookup: Lookup,
    /// Pairs in order of how far apart the two blocks land.
    by_distance: Vec<(f32, usize)>,
}

impl Planner {
    pub fn new(lib: Library) -> Self {
        let mut by_distance: Vec<_> = (0..lib.pairs)
            .map(|i| {
                let [a, b] = lib.pair(i).map(|h| lib.end(h));
                ((a[0] - b[0]).hypot(a[1] - b[1]), i)
            })
            .collect();
        by_distance.sort_by(|a, b| a.0.total_cmp(&b.0));
        Planner { lookup: Lookup::new(&lib), lib, by_distance }
    }

    /// Makes plans until time is up and returns the best one. There is always at least one.
    /// It stops early once the name is complete and `crashes` blocks crash on the way.
    pub fn plan(&self, req: &Request, budget_ms: f64, crashes: usize, now: impl Fn() -> f64) -> (Plan, usize) {
        let (start, mut rng) = (now(), Rng::new(req.seed));
        let mut best = self.attempt(req, rng.next());
        for made in 1.. {
            let done = best.filled == req.spots.len() && best.stray == 0 && best.count(Kind::Crash) >= crashes;
            let used = now() - start;
            if done || used + used / made as f64 > budget_ms {
                return (best, made);
            }
            let next = self.attempt(req, rng.next());
            if next.score() > best.score() {
                best = next;
            }
        }
        unreachable!()
    }

    pub fn attempt(&self, req: &Request, seed: u64) -> Plan {
        Attempt::new(self, req, seed).run()
    }
}

#[derive(Clone, Copy)]
struct Space {
    low: [f32; 3],
    high: [f32; 3],
}

/// A path together with the space it sweeps in each stretch, so that distant paths are ruled out at once.
#[derive(Clone)]
struct Path {
    poses: Vec<Pose>,
    space: [Space; STRETCHES],
    /// First frame at which it lies still for good.
    still: usize,
}

impl Path {
    fn new() -> Self {
        Path { poses: vec![Pose::default(); F], space: [Space { low: [0.0; 3], high: [0.0; 3] }; STRETCHES], still: 0 }
    }
    fn measure(&mut self) {
        for (c, s) in self.space.iter_mut().enumerate() {
            *s = Space { low: [f32::MAX; 3], high: [f32::MIN; 3] };
            for pose in &self.poses[c * STRETCH..=((c + 1) * STRETCH).min(F - 1)] {
                for i in 0..3 {
                    s.low[i] = s.low[i].min(pose.p[i]);
                    s.high[i] = s.high[i].max(pose.p[i]);
                }
            }
        }
    }
    fn end(&self) -> [f32; 2] {
        let p = self.poses[F - 1].p;
        [p[0], p[2]]
    }

    /// Do the two ever come closer than a hair, up to frame `until`?
    fn meets(&self, other: &Path, until: usize) -> bool {
        const NEAR: f32 = 1.75;
        for c in HIT / STRETCH..STRETCHES {
            let from = (c * STRETCH).max(HIT);
            let to = ((c + 1) * STRETCH).min(until).min(F - 1);
            if from >= to {
                break;
            }
            let (a, b) = (&self.space[c], &other.space[c]);
            if (0..3).any(|i| a.low[i] - b.high[i] > NEAR || b.low[i] - a.high[i] > NEAR) {
                continue;
            }
            for f in from..to {
                let (a, b) = (&self.poses[f..f + 2], &other.poses[f..f + 2]);
                if closest(a, b) < 3.05 && first_touch([&a[0], &a[1]], [&b[0], &b[1]], 0.01).is_some() {
                    return true;
                }
            }
        }
        false
    }
}

/// Smallest squared distance between the two centres during one frame.
fn closest(a: &[Pose], b: &[Pose]) -> f32 {
    let (mut dot, mut speed) = (0.0, 0.0);
    let (mut from, mut slide) = ([0.0; 3], [0.0; 3]);
    for i in 0..3 {
        from[i] = a[0].p[i] - b[0].p[i];
        slide[i] = a[1].p[i] - b[1].p[i] - from[i];
        dot += from[i] * slide[i];
        speed += slide[i] * slide[i];
    }
    let t = if speed > 1e-9 { (-dot / speed).clamp(0.0, 1.0) } else { 0.0 };
    (0..3).map(|i| (from[i] + t * slide[i]).powi(2)).sum()
}

enum Clash {
    None,
    One(usize),
    Hopeless,
}

struct Attempt<'a> {
    on: &'a Planner,
    req: &'a Request<'a>,
    rng: Rng,
    /// Everything decided so far.
    paths: Vec<Path>,
    info: Vec<Info>,
    /// Which spot each decided block is for.
    goal: Vec<Option<usize>>,
    /// Blocks on the table that have no job yet. They lie in the way until the shock reaches them.
    waiting: Vec<bool>,
    lying: Vec<Path>,
    open: Vec<usize>,
    ball: [[f32; 3]; 60],
    trial: Path,
    partner: Path,
    found: Vec<Use>,
}

impl<'a> Attempt<'a> {
    fn new(on: &'a Planner, req: &'a Request<'a>, seed: u64) -> Self {
        let lying = req.blocks.iter().map(|b| {
            let mut p = Path::new();
            p.poses.fill(b.pose());
            p.measure();
            p.still = req.hit.reaches(b.x, b.z) + 6;
            p
        });
        Attempt {
            on,
            req,
            rng: Rng::new(seed),
            paths: Vec::with_capacity(req.blocks.len() + req.spots.len()),
            info: vec![],
            goal: vec![],
            waiting: vec![true; req.blocks.len()],
            lying: lying.collect(),
            open: vec![],
            ball: std::array::from_fn(|i| {
                let f = HIT as f32 - 4.0 + i as f32 * 0.5;
                [req.hit.x, ball_y(f), req.hit.z]
            }),
            trial: Path::new(),
            partner: Path::new(),
            found: vec![],
        }
    }

    fn run(mut self) -> Plan {
        let spots = self.req.spots.len();
        // 1. Too many blocks: the most crowded ones leave first, because they have the fewest ways out.
        let mut crowd: Vec<_> = (0..self.req.blocks.len()).map(|i| (self.neighbours(i) as f32 + self.rng.range(0.0, 0.9), i)).collect();
        crowd.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut spare = self.req.blocks.len().saturating_sub(spots * 4 / 5);
        for (_, b) in &crowd {
            if spare == 0 {
                break;
            }
            spare -= self.send_away(*b, 80) as usize;
        }
        // 2. The others hop to a letter, again the crowded ones first.
        let mut todo: Vec<_> = (0..spots).collect();
        self.rng.shuffle(&mut todo);
        for spot in todo {
            let [x, z] = self.req.spots[spot];
            let ready = crowd.iter().map(|c| c.1).filter(|b| {
                let b = (self.waiting[*b], &self.req.blocks[*b]);
                b.0 && (2.2..15.0).contains(&(b.1.x - x).hypot(b.1.z - z))
            });
            let ready: Vec<_> = ready.take(40).collect();
            if !ready.iter().any(|b| self.hop_to(*b, spot, 8)) {
                self.open.push(spot);
            }
        }
        // 3. Whoever has no job yet leaves, before new blocks come in and get in the way.
        self.clear_table();
        // 4. The empty spots are filled from outside, by crashing pairs as far as possible.
        self.bring_pairs();
        // Spots that are hard to reach get a second go with later arrivals, when the others have landed.
        for (tries, late) in [(700, false), (3000, true)] {
            for spot in std::mem::take(&mut self.open) {
                if !self.bring_one(spot, tries, late) {
                    self.open.push(spot);
                }
            }
        }
        self.finish()
    }

    fn neighbours(&self, i: usize) -> usize {
        let b = &self.req.blocks[i];
        self.req.blocks.iter().filter(|o| (o.x - b.x).powi(2) + (o.z - b.z).powi(2) < 2.6).count()
    }

    fn lay_trial(&mut self, lay: &Lay) {
        self.on.lib.place(lay, &mut self.trial.poses);
        self.trial.still = lay.at + self.on.lib.frames(lay.hop);
    }

    /// Is the trial path clear of the ball, from just before it lands?
    fn clears_ball(&self, path: &Path) -> bool {
        self.ball.iter().enumerate().all(|(i, at)| {
            let f = HIT - 4 + i / 2;
            let (a, b) = (&path.poses[f], &path.poses[f + 1]);
            if (a.p[0] - at[0]).abs().max((a.p[2] - at[2]).abs()) > BALL_R + 3.0 {
                return true;
            }
            let pose = if i % 2 == 0 { *a } else { a.mix(b, 0.5) };
            let on_chain = pose.p[1] > at[1] && (pose.p[0] - at[0]).hypot(pose.p[2] - at[2]) < 1.4;
            !on_chain && pose.distance_to(*at) > BALL_R + 0.1
        })
    }

    /// What the path runs into. `me` is the block it belongs to, if that is on the table.
    fn clashes(&self, path: &Path, me: Option<usize>, one_allowed: bool) -> Clash {
        let end = path.end();
        let rests_on = |p: &Path| (p.end()[0] - end[0]).powi(2) + (p.end()[1] - end[1]).powi(2) < REST * REST;
        let mut hit = Clash::None;
        for i in (0..self.paths.len()).rev() {
            let p = &self.paths[i];
            if rests_on(p) || path.meets(p, path.still.max(p.still) + 1) {
                if !one_allowed || matches!(hit, Clash::One(_)) {
                    return Clash::Hopeless;
                }
                hit = Clash::One(i);
            }
        }
        for (i, p) in self.lying.iter().enumerate() {
            if self.waiting[i] && Some(i) != me && path.meets(p, p.still) {
                return Clash::Hopeless;
            }
        }
        hit
    }

    /// Tries one recording. Keeps it if nothing is in the way.
    fn try_out(&mut self, lay: Lay, kind: Kind, block: Option<usize>, goal: Option<usize>) -> bool {
        self.lay_trial(&lay);
        if !self.clears_ball(&self.trial) {
            return false;
        }
        self.trial.measure();
        if !matches!(self.clashes(&self.trial, block, false), Clash::None) {
            return false;
        }
        self.keep(lay, kind, block, goal);
        true
    }

    fn keep(&mut self, lay: Lay, kind: Kind, block: Option<usize>, goal: Option<usize>) {
        let turn = match block {
            Some(b) => times(undo(self.trial.poses[0].q), self.req.blocks[b].q),
            None => {
                let end = self.trial.poses[F - 1];
                let yaw = end.yaw() + self.rng.below(4) as f32 * FRAC_PI_2;
                times(undo(end.q), times(Pose::flat(0.0, 0.0, yaw).q, upright(self.req.sides[goal.unwrap()])))
            }
        };
        self.paths.push(self.trial.clone());
        self.info.push(Info { kind, block, lay: Some(lay), turn });
        self.goal.push(goal);
        if let Some(b) = block {
            self.waiting[b] = false;
        }
    }

    fn jump_time(&mut self, b: usize) -> usize {
        let block = &self.req.blocks[b];
        self.req.hit.reaches(block.x, block.z) + self.rng.below(7)
    }

    fn hop_to(&mut self, b: usize, spot: usize, tries: usize) -> bool {
        let (block, [x, z]) = (self.req.blocks[b], self.req.spots[spot]);
        let yaw = block.yaw();
        // the spot as the block sees it, looking the way it faces
        let [dx, dz] = turned(&Lay { angle: -yaw, ..Default::default() }, [x - block.x, z - block.z]);
        let mut found = std::mem::take(&mut self.found);
        self.on.lookup.near(dx, dz, AIM, &mut found);
        // where the wanted side is now, as the recorded block sees it for each quarter turn
        let wanted = direction(block.q, self.req.sides[spot]);
        let side: [u8; 4] = std::array::from_fn(|k| side_towards(Pose::flat(0.0, 0.0, yaw + k as f32 * FRAC_PI_2).q, wanted));
        found.retain(|u| self.on.lib.top(u.hop, u.mirror) == side[u.quarters as usize]);
        self.rng.shuffle(&mut found);
        let done = found.iter().take(tries).any(|u| {
            let at = self.jump_time(b);
            let lay = Lay { hop: u.hop, mirror: u.mirror, angle: yaw + u.angle(), x: block.x, z: block.z, at };
            self.try_out(lay, Kind::Hop, Some(b), Some(spot))
        });
        self.found = found;
        done
    }

    /// A long hop that takes this block out of the picture, if the first pick does.
    fn way_out(&mut self, b: usize) -> Option<Lay> {
        let block = self.req.blocks[b];
        let angle = block.yaw() + self.rng.below(4) as f32 * FRAC_PI_2;
        let lay = Lay { hop: self.on.lib.long_hop(&mut self.rng), mirror: self.rng.below(2) == 1, angle, x: block.x, z: block.z, at: self.jump_time(b) };
        let [x, z] = turned(&lay, self.on.lib.end(lay.hop));
        (!self.req.view.sees(x, z)).then_some(lay)
    }

    fn send_away(&mut self, b: usize, tries: usize) -> bool {
        (0..tries).any(|_| self.way_out(b).is_some_and(|lay| self.try_out(lay, Kind::Out, Some(b), None)))
    }

    fn clear_table(&mut self) {
        let mut stuck: Vec<_> = (0..self.waiting.len()).filter(|b| self.waiting[*b]).collect();
        self.rng.shuffle(&mut stuck);
        stuck.retain(|b| !self.send_away(*b, 300));
        // Still hemmed in: take the way of one other block, which then has to look for a new one.
        for _ in 0..60 {
            let Some(b) = stuck.pop() else { return };
            if self.any_letter(b) || self.send_away(b, 100) {
                continue;
            }
            let mut freed = None;
            for _ in 0..250 {
                let Some(lay) = self.way_out(b) else { continue };
                self.lay_trial(&lay);
                if !self.clears_ball(&self.trial) {
                    continue;
                }
                self.trial.measure();
                match self.clashes(&self.trial, Some(b), true) {
                    Clash::Hopeless => continue,
                    Clash::None => freed = Some(None),
                    Clash::One(other) => {
                        self.paths.swap_remove(other);
                        let was = self.info.swap_remove(other);
                        self.open.extend(self.goal.swap_remove(other));
                        self.waiting[was.block.unwrap()] = true;
                        freed = Some(was.block);
                    }
                }
                self.keep(lay, Kind::Out, Some(b), None);
                break;
            }
            match freed {
                Some(Some(other)) if !self.any_letter(other) && !self.send_away(other, 150) => stuck.insert(0, other),
                Some(_) => {}
                None => stuck.insert(0, b),
            }
        }
    }

    fn any_letter(&mut self, b: usize) -> bool {
        let block = self.req.blocks[b];
        let mut open = self.open.clone();
        self.rng.shuffle(&mut open);
        for spot in open {
            let [x, z] = self.req.spots[spot];
            if (2.2..15.0).contains(&(block.x - x).hypot(block.z - z)) && self.hop_to(b, spot, 4) {
                self.open.retain(|s| *s != spot);
                return true;
            }
        }
        false
    }

    fn bring_one(&mut self, spot: usize, tries: usize, late: bool) -> bool {
        let [x, z] = self.req.spots[spot];
        for _ in 0..tries {
            let hop = self.on.lib.long_hop(&mut self.rng);
            let latest = if late { OVER.saturating_sub(HIT + self.on.lib.frames(hop)).max(1) } else { 60 };
            let mut lay = Lay { hop, mirror: self.rng.below(2) == 1, angle: self.rng.range(0.0, TAU), at: HIT + self.rng.below(latest), ..Default::default() };
            let end = turned(&lay, self.on.lib.end(hop));
            lay.x = x - end[0] + self.rng.range(-AIM, AIM) * 0.7;
            lay.z = z - end[1] + self.rng.range(-AIM, AIM) * 0.7;
            if lay.at + self.on.lib.frames(hop) <= OVER && !self.req.view.sees(lay.x, lay.z) && self.try_out(lay, Kind::In, None, Some(spot)) {
                return true;
            }
        }
        false
    }

    /// Two empty spots, and a recorded crash whose blocks land just as far apart. Turning it does the rest.
    fn bring_pairs(&mut self) {
        const SLACK: f32 = 0.16;
        let list = &self.on.by_distance;
        if list.is_empty() {
            return;
        }
        let mut misses = 0usize;
        while self.open.len() > 1 && misses < 6000 {
            misses += 1;
            let i = self.rng.below(self.open.len());
            let j = self.rng.below(self.open.len());
            let [s, t] = [i, j].map(|i| self.req.spots[self.open[i]]);
            let (dx, dz) = (t[0] - s[0], t[1] - s[1]);
            let apart = dx.hypot(dz);
            let from = list.partition_point(|p| p.0 < apart - SLACK);
            let to = list.partition_point(|p| p.0 < apart + SLACK);
            if i == j || from == to {
                continue;
            }
            let hops = self.on.lib.pair(list[from + self.rng.below(to - from)].1);
            let mut lay = Lay { hop: hops[0], mirror: self.rng.below(2) == 1, at: HIT + self.rng.below(50), ..Default::default() };
            if lay.at + self.on.lib.frames(hops[0]) > OVER {
                continue;
            }
            let ends = hops.map(|h| turned(&lay, self.on.lib.end(h)));
            lay.angle = (ends[1][1] - ends[0][1]).atan2(ends[1][0] - ends[0][0]) - dz.atan2(dx);
            let ends = hops.map(|h| turned(&lay, self.on.lib.end(h)));
            lay.x = (s[0] + t[0] - ends[0][0] - ends[1][0]) / 2.0;
            lay.z = (s[1] + t[1] - ends[0][1] - ends[1][1]) / 2.0;
            let lays = hops.map(|hop| Lay { hop, ..lay });
            let in_view = |l: &Lay| {
                let p = self.on.lib.frame(l.hop, 0).p;
                let [x, z] = turned(l, [p[0], p[2]]);
                self.req.view.sees(x, z)
            };
            if lays.iter().any(in_view) || !self.alone(&lays[1]) {
                continue;
            }
            std::mem::swap(&mut self.trial, &mut self.partner);
            if !self.alone(&lays[0]) {
                continue;
            }
            self.keep(lays[0], Kind::Crash, None, Some(self.open[i]));
            std::mem::swap(&mut self.trial, &mut self.partner);
            self.keep(lays[1], Kind::Crash, None, Some(self.open[j]));
            self.open.swap_remove(i.max(j));
            self.open.swap_remove(i.min(j));
            misses = misses.saturating_sub(600);
        }
    }

    /// Lays the trial path and says whether it is clear of everything decided so far.
    fn alone(&mut self, lay: &Lay) -> bool {
        self.lay_trial(lay);
        if !self.clears_ball(&self.trial) {
            return false;
        }
        self.trial.measure();
        matches!(self.clashes(&self.trial, None, false), Clash::None)
    }

    fn finish(mut self) -> Plan {
        for b in 0..self.waiting.len() {
            if self.waiting[b] {
                let turn = times(undo(self.lying[b].poses[0].q), self.req.blocks[b].q);
                self.paths.push(self.lying[b].clone());
                self.info.push(Info { kind: Kind::Stay, block: Some(b), lay: None, turn });
            }
        }
        let near = |a: [f32; 2], b: [f32; 2]| (a[0] - b[0]).hypot(a[1] - b[1]) < 0.5;
        let ends: Vec<_> = self.paths.iter().map(Path::end).filter(|e| self.req.view.sees(e[0], e[1])).collect();
        Plan {
            filled: self.req.spots.iter().filter(|s| ends.iter().any(|e| near(*e, **s))).count(),
            stray: ends.iter().filter(|e| !self.req.spots.iter().any(|s| near(**e, *s))).count(),
            frames: self.paths.iter().flat_map(|p| p.poses.iter().copied()).collect(),
            info: self.info,
        }
    }
}
