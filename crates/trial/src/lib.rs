//! Throws many names in a row, each from where the last one landed, and checks every one.
use rigged_core::planner::{Kind, Plan, Planner, Request};
use rigged_core::rng::Rng;
use rigged_core::cube::times;
use rigged_core::{Block, F, Hit, View};

pub struct Layout {
    pub name: String,
    pub spots: Vec<[f32; 2]>,
    pub size: [f32; 2],
    /// Width / height of the screen it was made for.
    pub aspect: f32,
}

pub fn layouts() -> Vec<Layout> {
    let all: serde_json::Value = serde_json::from_str(include_str!("../layouts.json")).unwrap();
    let num = |v: &serde_json::Value| v.as_f64().unwrap() as f32;
    let one = |(name, v): (&String, &serde_json::Value)| Layout {
        name: name.clone(),
        spots: v["spots"].as_array().unwrap().iter().map(|p| [num(&p[0]), num(&p[1])]).collect(),
        size: [num(&v["size"]["w"]), num(&v["size"]["z"])],
        aspect: num(&v["aspect"]),
    };
    all.as_object().unwrap().iter().map(one).collect()
}

/// The page's camera (web/src/stage/scene.ts): 78 degrees up, far enough away for the name to fit above the controls,
/// which take about a fifth of the height.
pub fn view(size: [f32; 2], aspect: f32) -> View {
    let (tilt, half) = (78f32.to_radians(), 13f32.to_radians().tan());
    let (squeeze, shift) = (1.34, 0.185);
    let away = ((size[0] + 4.0) / 2.0 / (half * aspect) + 11.0 * tilt.cos()).max((size[1] * tilt.sin() + 7.0) / 2.0 / half * squeeze);
    let (s, c) = tilt.sin_cos();
    // The camera's axes seen from the table: right is x, up is (0, c, -s), back is (0, s, c).
    let (near, far) = (10.0, 400.0);
    let (a, b) = ((far + near) / (near - far), 2.0 * far * near / (near - far));
    let (fx, fy) = (1.0 / (half * aspect), 1.0 / half);
    View([fx, 0.0, 0.0, 0.0, 0.0, fy * c - shift * s, a * s, -s, 0.0, -fy * s - shift * c, a * c, -c, 0.0, shift * away, b - a * away, away])
}

/// A free place for the ball. `aimed` ones may be anywhere in the picture, like a visitor's tap.
pub fn aim(rng: &mut Rng, blocks: &[Block], size: [f32; 2], aimed: bool) -> Hit {
    let (w, d, room) = if aimed { (size[0] * 0.5, size[1] * 0.5 + 3.0, 3.1) } else { (size[0] * 0.32, size[1] * 0.5 + 1.0, 3.6) };
    let mut best = (Hit { x: 0.0, z: 0.0 }, 0.0);
    for _ in 0..400 {
        let hit = Hit { x: rng.range(-w, w), z: rng.range(-d, d) };
        let free = blocks.iter().map(|b| (b.x - hit.x).hypot(b.z - hit.z)).fold(99.0, f32::min);
        if free > best.1 {
            best = (hit, free);
        }
        if free > room {
            break;
        }
    }
    best.0
}

pub fn tidy(layout: &Layout, rng: &mut Rng) -> Vec<Block> {
    layout.spots.iter().map(|s| Block::new(s[0], s[1], rng.range(0.0, 1.57), rng.below(6) as u8)).collect()
}

/// Which side should be on top in each spot: the same one everywhere, or all six in bands from left to right.
pub fn paint(rng: &mut Rng, layout: &Layout) -> Vec<u8> {
    let one = rng.below(12) as u8;
    let (left, right) = layout.spots.iter().fold((f32::MAX, f32::MIN), |(l, r), s| (l.min(s[0]), r.max(s[0])));
    layout.spots.iter().map(|s| if one < 6 { one } else { ((s[0] - left) / (right - left) * 5.99) as u8 }).collect()
}

/// The blocks left in the picture afterwards.
pub fn landed(plan: &Plan, view: &View) -> Vec<Block> {
    let ends = plan.info.iter().enumerate().map(|(i, info)| (plan.path(i)[F - 1], info.turn));
    ends.filter(|(p, _)| view.sees(p.p[0], p.p[2])).map(|(p, turn)| Block { x: p.p[0], z: p.p[2], q: times(p.q, turn) }).collect()
}

#[derive(Default, Clone, Debug)]
pub struct Tally {
    pub throws: usize,
    pub spots: usize,
    pub filled: usize,
    pub stray: usize,
    pub kinds: [usize; 5],
    pub off_recording: usize,
    pub too_deep: usize,
    pub deepest: f32,
    pub in_ball: usize,
    pub popped_in: usize,
    pub repainted: usize,
    pub wrong_side: usize,
    pub ms: Vec<f64>,
    /// Name and number of empty places, for throws that miss any.
    pub short: Vec<(String, usize)>,
    pub tries: usize,
}

/// One chain of five throws, starting from a tidy HELLO.
pub fn chain(planner: &Planner, all: &[Layout], seed: u64, budget: f64, crashes: usize, tally: &mut Tally) {
    let mut rng = Rng::new(seed);
    let tall = seed % 2 == 0;
    let first = if tall { "HELLO tall" } else { "HELLO" };
    let mut blocks = tidy(all.iter().find(|l| l.name == first).unwrap(), &mut rng);
    let start = std::time::Instant::now();
    let now = || start.elapsed().as_secs_f64() * 1e3;
    for throw in 0..5 {
        // one visitor keeps the same screen
        let layout = loop {
            let l = &all[rng.below(all.len())];
            if (l.aspect < 1.0) == tall {
                break l;
            }
        };
        let view = view(layout.size, layout.aspect);
        let hit = aim(&mut rng, &blocks, layout.size, throw % 2 == 1);
        let sides = paint(&mut rng, layout);
        let req = Request { blocks: &blocks, spots: &layout.spots, sides: &sides, hit, view, seed: rng.next() };
        let t = now();
        let (plan, tries) = planner.plan(&req, budget, crashes, now);
        tally.ms.push(now() - t);
        let r = rigged_core::audit::check(&planner.lib, &req, &plan);
        tally.throws += 1;
        if plan.filled < layout.spots.len() {
            tally.short.push((layout.name.clone(), layout.spots.len() - plan.filled));
        }
        tally.tries += tries;
        tally.spots += layout.spots.len();
        tally.filled += plan.filled;
        tally.stray += plan.stray;
        for (n, k) in tally.kinds.iter_mut().zip([Kind::Hop, Kind::In, Kind::Crash, Kind::Out, Kind::Stay]) {
            *n += plan.count(k);
        }
        tally.off_recording += r.off_recording;
        tally.too_deep += r.too_deep;
        tally.deepest = tally.deepest.max(r.deepest);
        tally.in_ball += r.in_ball;
        tally.popped_in += r.popped_in;
        tally.repainted += r.repainted;
        tally.wrong_side += r.wrong_side;
        blocks = landed(&plan, &view);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rigged_core::{audit, physics};

    #[test]
    fn plans_are_repeatable_and_tampering_is_noticed() {
        let planner = Planner::new(recorder::library(1500, 300, 60, 1));
        let (all, mut rng) = (layouts(), Rng::new(4));
        let find = |n: &str| all.iter().find(|l| l.name == n).unwrap();
        let (blocks, maria) = (tidy(find("HELLO"), &mut rng), find("MARIA"));
        let hit = aim(&mut rng, &blocks, maria.size, false);
        let sides = vec![4; maria.spots.len()];
        let req = Request { blocks: &blocks, spots: &maria.spots, sides: &sides, hit, view: view(maria.size, 1.13), seed: 9 };
        let mut plan = planner.attempt(&req, 9);
        assert!(plan.frames == planner.attempt(&req, 9).frames);
        assert!(plan.count(Kind::Crash) > 0 && plan.filled > 80);
        let fair = audit::check(&planner.lib, &req, &plan);
        assert_eq!((fair.off_recording, fair.in_ball, fair.too_deep, fair.popped_in, fair.repainted, fair.wrong_side), (0, 0, 0, 0, 0, 0), "{fair:?}");
        // every block on the table is accounted for exactly once
        let mut used: Vec<_> = plan.info.iter().filter_map(|i| i.block).collect();
        used.sort();
        assert_eq!(used, (0..blocks.len()).collect::<Vec<_>>());

        plan.frames[120].p[0] += 0.05;
        assert_eq!(audit::check(&planner.lib, &req, &plan).off_recording, 1);
        // painting a block over during the throw is noticed too
        let i = plan.info.iter().position(|i| i.kind == Kind::Hop).unwrap();
        plan.info[i].turn = times(plan.info[i].turn, rigged_core::cube::upright(4));
        let caught = audit::check(&planner.lib, &req, &plan);
        assert_eq!((caught.repainted, caught.wrong_side), (1, 1));
        assert_eq!(physics::honest(&blocks, hit, 1).len(), blocks.len() * F);
    }
}
