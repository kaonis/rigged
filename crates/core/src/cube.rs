//! Cubes of side 1: where they are, how far apart they are, and when two moving ones first touch.
//!
//! Every cube is painted the same way, one colour per side. The sides are numbered +x -x +y -y +z -z.

/// Position of the centre and rotation (x, y, z, w).
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pose {
    pub p: [f32; 3],
    pub q: [f32; 4],
}

type V = [f32; 3];
fn dot(a: V, b: V) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V, b: V) -> V {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn sub(a: V, b: V) -> V {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/// A rotation (x, y, z, w).
pub type Turn = [f32; 4];

/// First `b`, then `a`.
pub fn times(a: Turn, b: Turn) -> Turn {
    let ([ax, ay, az, aw], [bx, by, bz, bw]) = (a, b);
    [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
}
pub fn undo([x, y, z, w]: Turn) -> Turn {
    [-x, -y, -z, w]
}

fn axes([x, y, z, w]: Turn) -> [V; 3] {
    [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + z * w), 2.0 * (x * z - y * w)],
        [2.0 * (x * y - z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + x * w)],
        [2.0 * (x * z + y * w), 2.0 * (y * z - x * w), 1.0 - 2.0 * (x * x + y * y)],
    ]
}

/// Where a side of a turned cube points.
pub fn direction(q: Turn, side: u8) -> V {
    axes(q)[side as usize / 2].map(|v| if side % 2 == 0 { v } else { -v })
}
/// Which side of a turned cube points that way.
pub fn side_towards(q: Turn, way: V) -> u8 {
    (0..6).max_by(|a, b| dot(direction(q, *a), way).total_cmp(&dot(direction(q, *b), way))).unwrap()
}
pub fn side_up(q: Turn) -> u8 {
    side_towards(q, [0.0, 1.0, 0.0])
}
/// The shortest turn that brings a side to the top.
pub fn upright(side: u8) -> Turn {
    const S: f32 = std::f32::consts::FRAC_1_SQRT_2;
    [[0.0, 0.0, S, S], [0.0, 0.0, -S, S], [0.0, 0.0, 0.0, 1.0], [1.0, 0.0, 0.0, 0.0], [-S, 0.0, 0.0, S], [S, 0.0, 0.0, S]][side as usize]
}

/// Farthest two touching cubes' centres can be from each other: two half diagonals.
pub const REACH: f32 = 1.732_051;

impl Pose {
    pub fn flat(x: f32, z: f32, yaw: f32) -> Self {
        Pose { p: [x, 0.5, z], q: [0.0, (yaw / 2.0).sin(), 0.0, (yaw / 2.0).cos()] }
    }

    /// The cube's three side directions.
    pub fn axes(&self) -> [V; 3] {
        axes(self.q)
    }

    /// Between this pose and the next frame's, `t` from 0 to 1. This is also how the page draws it.
    pub fn mix(&self, next: &Pose, t: f32) -> Pose {
        let same = (0..4).map(|i| self.q[i] * next.q[i]).sum::<f32>() >= 0.0;
        let mut q = [0.0; 4];
        for i in 0..4 {
            let to = if same { next.q[i] } else { -next.q[i] };
            q[i] = self.q[i] + (to - self.q[i]) * t;
        }
        let len = q.iter().map(|v| v * v).sum::<f32>().sqrt();
        let mut p = [0.0; 3];
        for i in 0..3 {
            p[i] = self.p[i] + (next.p[i] - self.p[i]) * t;
        }
        Pose { p, q: q.map(|v| v / len) }
    }

    /// Angle between two rotations.
    pub fn turned(&self, other: &Pose) -> f32 {
        let d = (0..4).map(|i| self.q[i] * other.q[i]).sum::<f32>().abs().min(1.0);
        // acos is too coarse near 1, so use the chord between the two instead
        2.0 * (2.0 - 2.0 * d).max(0.0).sqrt().min(2.0f32.sqrt()) * 1.111
    }

    pub fn is_flat(&self) -> bool {
        (self.p[1] - 0.5).abs() < 0.01 && self.axes().iter().any(|a| a[1].abs() > 0.9999)
    }

    /// The direction a flat block faces.
    pub fn yaw(&self) -> f32 {
        let a = self.axes();
        let side = a.iter().find(|a| a[1].abs() < 0.5).unwrap();
        (-side[2]).atan2(side[0])
    }

    /// Distance from a point to the surface of the cube (0 if the point is inside).
    pub fn distance_to(&self, point: V) -> f32 {
        let d = sub(point, self.p);
        self.axes().iter().map(|a| (dot(d, *a).abs() - 0.5).max(0.0).powi(2)).sum::<f32>().sqrt()
    }
}

/// The gap between two cubes, never more than the true one. Negative means that deep inside each other.
///
/// Separating axes: two boxes are apart exactly if they are apart when seen along one of 15 directions.
pub fn gap(a: &Pose, b: &Pose) -> f32 {
    let d = sub(b.p, a.p);
    let far = dot(d, d).sqrt() - REACH;
    // Only a shortcut for blocks that are clearly apart. Close to 0 this rough answer would look like a touch.
    if far > 0.1 {
        return far;
    }
    let (x, y) = (a.axes(), b.axes());
    let along = |dir: V| {
        let half: f32 = x.iter().chain(&y).map(|s| dot(dir, *s).abs()).sum();
        dot(dir, d).abs() - half * 0.5
    };
    let mut best = f32::MIN;
    for dir in x.iter().chain(&y) {
        best = best.max(along(*dir));
    }
    for i in x {
        for j in y {
            let c = cross(i, j);
            let len = dot(c, c).sqrt();
            if len > 1e-3 {
                best = best.max(along(c.map(|v| v / len)));
            }
        }
    }
    best
}

/// The first moment in one frame (0 to 1) when two moving cubes come closer than `margin`.
///
/// It never samples blindly: if the gap is g and they close at speed v, nothing can happen for g / v.
pub fn first_touch(a: [&Pose; 2], b: [&Pose; 2], margin: f32) -> Option<f32> {
    if a[0] == a[1] && b[0] == b[1] {
        return (gap(a[0], b[0]) <= margin).then_some(0.0);
    }
    let slide = sub(sub(b[1].p, b[0].p), sub(a[1].p, a[0].p));
    let speed = dot(slide, slide).sqrt() + 0.5 * REACH * (a[0].turned(a[1]) + b[0].turned(b[1]));
    let mut t = 0.0;
    loop {
        let g = gap(&a[0].mix(a[1], t), &b[0].mix(b[1], t)) - margin;
        if g <= 0.0 {
            return Some(t);
        }
        if t >= 1.0 || speed < 1e-6 {
            return None;
        }
        t = (t + g.max(0.01) / speed).min(1.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::FRAC_PI_4;

    #[test]
    fn every_side_can_be_brought_to_the_top() {
        for side in 0..6 {
            for yaw in [0.0, 0.7, 4.0] {
                let q = times(Pose::flat(0.0, 0.0, yaw).q, upright(side));
                assert_eq!(side_up(q), side);
                assert!(Pose { p: [0.0, 0.5, 0.0], q }.is_flat());
                assert_eq!(side_up(times(undo(q), q)), 2);
            }
        }
    }

    #[test]
    fn gap_of_two_flat_cubes() {
        assert!((gap(&Pose::flat(0.0, 0.0, 0.0), &Pose::flat(1.2, 0.0, 0.0)) - 0.2).abs() < 1e-4);
        let corner = gap(&Pose::flat(0.0, 0.0, 0.0), &Pose::flat(1.2, 0.0, FRAC_PI_4));
        assert!((corner + 0.0071).abs() < 1e-3, "{corner}");
        assert!(gap(&Pose::flat(0.0, 0.0, 0.0), &Pose::flat(9.0, 0.0, 0.0)) > 7.0);
    }

    #[test]
    fn fast_cubes_cannot_slip_through_each_other() {
        let still = Pose::flat(0.0, 0.0, 0.0);
        let (from, to) = (Pose::flat(-4.0, 0.3, 0.2), Pose::flat(4.0, 0.3, 0.9));
        let t = first_touch([&still, &still], [&from, &to], 0.0).unwrap();
        assert!((0.3..0.45).contains(&t), "{t}");
        let past = [Pose::flat(-4.0, 1.6, 0.0), Pose::flat(4.0, 1.6, 0.0)];
        assert_eq!(first_touch([&still, &still], [&past[0], &past[1]], 0.0), None);
    }

    #[test]
    fn passing_close_by_is_not_a_touch() {
        // Slides past at a distance where turned cubes could touch, but these two do not.
        let still = Pose::flat(0.0, 0.0, 0.0);
        for i in 0..100 {
            let x = 1.4 + i as f32 * 0.01;
            let (a, b) = (Pose::flat(x, 0.0, 0.0), Pose::flat(x + 0.02, 0.1, 0.0));
            assert_eq!(first_touch([&still, &still], [&a, &b], 0.01), None, "at {x}");
        }
    }

    #[test]
    fn turning_speed_is_never_underestimated() {
        for i in 1..60 {
            let a = i as f32 * 0.05;
            let got = Pose::flat(0.0, 0.0, 0.0).turned(&Pose::flat(0.0, 0.0, a));
            assert!(got >= a * 0.999, "{a} {got}");
        }
    }

    #[test]
    fn distance_from_a_point() {
        let c = Pose::flat(0.0, 0.0, 0.0);
        assert!((c.distance_to([2.0, 0.5, 0.0]) - 1.5).abs() < 1e-5);
        assert_eq!(c.distance_to([0.1, 0.4, 0.2]), 0.0);
    }
}
