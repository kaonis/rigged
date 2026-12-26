//! The honesty tests. They know nothing about how the planner works: they look at the finished throw.
use crate::cube::{Pose, REACH, gap};
use crate::hops::Library;
use crate::planner::{Kind, Plan, Request};
use crate::{BALL_R, F, HIT, ball_y};

#[derive(Clone, Debug, Default)]
pub struct Report {
    /// Blocks that are anywhere, in any frame, other than where their recording puts them.
    pub off_recording: usize,
    /// How deep any block ever goes into another, as a part of a block.
    pub deepest: f32,
    /// Blocks that go more than 5% into another.
    pub too_deep: usize,
    /// Blocks that are ever inside the ball.
    pub in_ball: usize,
    /// Blocks from outside that were in the picture when they should have been out of it.
    pub popped_in: usize,
}

/// Looks eight times per frame.
const LOOKS: usize = 8;

pub fn check(lib: &Library, req: &Request, plan: &Plan) -> Report {
    let mut report = Report::default();
    let mut path = vec![Pose::default(); F];
    let n = plan.info.len();
    for (i, info) in plan.info.iter().enumerate() {
        match (info.lay, info.block) {
            (Some(lay), _) => lib.place(&lay, &mut path),
            (None, b) => {
                let b = req.blocks[b.unwrap()];
                path.fill(Pose::flat(b.x, b.z, b.yaw));
            }
        }
        let start = path[0].p;
        let same_start = info.block.is_none_or(|b| (req.blocks[b].x - start[0]).hypot(req.blocks[b].z - start[2]) < 0.02);
        report.off_recording += (path != plan.path(i) || !same_start) as usize;
        report.popped_in += (matches!(info.kind, Kind::In | Kind::Crash) && req.view.sees(start[0], start[2])) as usize;
    }
    let mut deep = vec![false; n];
    let mut in_ball = vec![false; n];
    let mut now = vec![Pose::default(); n];
    for step in HIT * LOOKS..(F - 1) * LOOKS {
        let (f, t) = (step / LOOKS, (step % LOOKS) as f32 / LOOKS as f32);
        for (i, pose) in now.iter_mut().enumerate() {
            let p = plan.path(i);
            *pose = if p[f] == p[f + 1] { p[f] } else { p[f].mix(&p[f + 1], t) };
        }
        let ball = [req.hit.x, ball_y(f as f32 + t), req.hit.z];
        if ball[1] < 40.0 {
            for (i, pose) in now.iter().enumerate() {
                in_ball[i] |= pose.distance_to(ball) < BALL_R - 0.02;
            }
        }
        for i in 0..n {
            for j in i + 1..n {
                let (a, b) = (&now[i], &now[j]);
                if (0..3).map(|k| (a.p[k] - b.p[k]).powi(2)).sum::<f32>() < REACH * REACH {
                    let depth = -gap(a, b);
                    report.deepest = report.deepest.max(depth);
                    if depth > 0.05 {
                        (deep[i], deep[j]) = (true, true);
                    }
                }
            }
        }
    }
    report.too_deep = deep.iter().filter(|d| **d).count();
    report.in_ball = in_ball.iter().filter(|d| **d).count();
    report
}
