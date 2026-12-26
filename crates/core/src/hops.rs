//! The recorded hops. Each one is a real, unedited recording of blocks jumping on an empty table.
use crate::cube::{Pose, side_up};
use crate::{F, rng::Rng};

/// Steps per block for stored positions, and per unit for stored rotations.
const POS: f32 = 300.0;
const ROT: f32 = 32767.0;
const MAGIC: &[u8; 4] = b"HOP1";

/// Hops are numbered: short ones, then long ones, then pairs (two numbers each) that really collided.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Library {
    pub short: usize,
    pub long: usize,
    pub pairs: usize,
    len: Vec<usize>,
    start: Vec<usize>,
    data: Vec<[i16; 7]>,
}

/// How a recording is laid into the world: mirrored or not, turned, moved, and started at a frame.
/// Those four are all that is ever done to it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Lay {
    pub hop: u32,
    pub mirror: bool,
    pub angle: f32,
    pub x: f32,
    pub z: f32,
    pub at: usize,
}

impl Library {
    pub fn new(short: &[Vec<Pose>], long: &[Vec<Pose>], pairs: &[[Vec<Pose>; 2]]) -> Self {
        let mut lib = Library { short: short.len(), long: long.len(), pairs: pairs.len(), ..Default::default() };
        for path in short.iter().chain(long).chain(pairs.iter().flatten()) {
            lib.start.push(lib.data.len());
            lib.len.push(path.len());
            lib.data.extend(path.iter().map(|s| {
                let mut row = [0i16; 7];
                (0..3).for_each(|i| row[i] = (s.p[i] * POS).round() as i16);
                (0..4).for_each(|i| row[i + 3] = (s.q[i] * ROT).round() as i16);
                row
            }));
        }
        lib
    }

    pub fn count(&self) -> usize {
        self.len.len()
    }
    pub fn frames(&self, hop: u32) -> usize {
        self.len[hop as usize]
    }
    pub fn long_hop(&self, rng: &mut Rng) -> u32 {
        (self.short + rng.below(self.long)) as u32
    }
    /// The two recordings of pair number `i`.
    pub fn pair(&self, i: usize) -> [u32; 2] {
        let first = (self.short + self.long + 2 * i) as u32;
        [first, first + 1]
    }

    /// One frame exactly as recorded.
    pub fn frame(&self, hop: u32, f: usize) -> Pose {
        let d = &self.data[self.start[hop as usize] + f.min(self.frames(hop) - 1)];
        Pose {
            p: [d[0] as f32 / POS, d[1] as f32 / POS, d[2] as f32 / POS],
            q: [d[3] as f32 / ROT, d[4] as f32 / ROT, d[5] as f32 / ROT, d[6] as f32 / ROT],
        }
    }
    pub fn end(&self, hop: u32) -> [f32; 2] {
        let p = self.frame(hop, usize::MAX).p;
        [p[0], p[2]]
    }

    /// The side that is on top at the end.
    pub fn top(&self, hop: u32, mirror: bool) -> u8 {
        side_up(Turn::new(&Lay { mirror, ..Default::default() }).apply(self.frame(hop, usize::MAX)).q)
    }

    /// The block's whole path through the throw. It waits at the start and stays at the end.
    pub fn place(&self, lay: &Lay, out: &mut [Pose]) {
        debug_assert_eq!(out.len(), F);
        let turn = Turn::new(lay);
        let last = self.frames(lay.hop) - 1;
        let first = turn.apply(self.frame(lay.hop, 0));
        let rest = turn.apply(self.frame(lay.hop, last));
        for (f, slot) in out.iter_mut().enumerate() {
            *slot = match f.checked_sub(lay.at) {
                None | Some(0) => first,
                Some(g) if g >= last => rest,
                Some(g) => turn.apply(self.frame(lay.hop, g)),
            };
        }
    }

    /// Smaller on disk without losing anything: store only how far each number is from a straight-line guess,
    /// with all low bytes first and all high bytes after, so that a general compressor does well on it.
    pub fn pack(&self) -> Vec<u8> {
        let mut out = MAGIC.to_vec();
        for n in [self.short, self.long, self.pairs] {
            out.extend((n as u32).to_le_bytes());
        }
        for n in &self.len {
            out.extend((*n as u16).to_le_bytes());
        }
        let mut high = Vec::with_capacity(self.data.len() * 7);
        for c in 0..7 {
            for (s, n) in self.start.iter().zip(&self.len) {
                let (mut a, mut b) = (0i16, 0i16);
                for (i, row) in self.data[*s..s + n].iter().enumerate() {
                    let miss = row[c].wrapping_sub(guess(i, a, b));
                    let z = ((miss << 1) ^ (miss >> 15)) as u16;
                    out.push(z as u8);
                    high.push((z >> 8) as u8);
                    (a, b) = (b, row[c]);
                }
            }
        }
        out.extend(high);
        out
    }

    pub fn unpack(bytes: &[u8]) -> Result<Library, String> {
        let bad = || "the hop file is damaged".to_string();
        if bytes.len() < 16 || &bytes[..4] != MAGIC {
            return Err("this is not a hop file".into());
        }
        let n = |i: usize| u32::from_le_bytes(bytes[4 + i * 4..8 + i * 4].try_into().unwrap()) as usize;
        let mut lib = Library { short: n(0), long: n(1), pairs: n(2), ..Default::default() };
        let count = lib.short.checked_add(lib.long).and_then(|v| v.checked_add(lib.pairs.checked_mul(2)?)).ok_or_else(bad)?;
        let lens = bytes.get(16..).and_then(|b| b.get(..count.checked_mul(2)?)).ok_or_else(bad)?;
        let mut total = 0;
        for l in lens.chunks_exact(2) {
            let l = u16::from_le_bytes([l[0], l[1]]) as usize;
            if l == 0 {
                return Err(bad());
            }
            lib.start.push(total);
            lib.len.push(l);
            total += l;
        }
        let body = &bytes[16 + count * 2..];
        if body.len() != total * 14 {
            return Err(bad());
        }
        let (low, high) = body.split_at(total * 7);
        lib.data = vec![[0; 7]; total];
        let mut k = 0;
        for c in 0..7 {
            for (s, n) in lib.start.iter().zip(&lib.len) {
                let (mut a, mut b) = (0i16, 0i16);
                for (i, row) in lib.data[*s..s + n].iter_mut().enumerate() {
                    let z = u16::from_le_bytes([low[k], high[k]]);
                    let miss = (z >> 1) as i16 ^ -((z & 1) as i16);
                    row[c] = guess(i, a, b).wrapping_add(miss);
                    (a, b) = (b, row[c]);
                    k += 1;
                }
            }
        }
        Ok(lib)
    }
}

/// The last two numbers carried on in a straight line.
fn guess(i: usize, a: i16, b: i16) -> i16 {
    if i < 2 { b } else { b.wrapping_mul(2).wrapping_sub(a) }
}

struct Turn {
    mirror: f32,
    sin: f32,
    cos: f32,
    half_sin: f32,
    half_cos: f32,
    x: f32,
    z: f32,
}

impl Turn {
    fn new(lay: &Lay) -> Self {
        let ((sin, cos), (half_sin, half_cos)) = (lay.angle.sin_cos(), (lay.angle / 2.0).sin_cos());
        Turn { mirror: if lay.mirror { -1.0 } else { 1.0 }, sin, cos, half_sin, half_cos, x: lay.x, z: lay.z }
    }
    fn apply(&self, s: Pose) -> Pose {
        let (x, z) = (s.p[0] * self.mirror, s.p[2]);
        let [qx, qy, qz, qw] = [s.q[0], s.q[1] * self.mirror, s.q[2] * self.mirror, s.q[3]];
        let (h, c) = (self.half_sin, self.half_cos);
        Pose {
            p: [self.x + x * self.cos + z * self.sin, s.p[1], self.z - x * self.sin + z * self.cos],
            q: [c * qx + h * qz, c * qy + h * qw, c * qz - h * qx, c * qw - h * qy],
        }
    }
}

/// Where a point next to the block ends up after a mirror and a turn.
pub fn turned(lay: &Lay, p: [f32; 2]) -> [f32; 2] {
    let end = Turn::new(lay).apply(Pose { p: [p[0], 0.5, p[1]], q: [0.0, 0.0, 0.0, 1.0] }).p;
    [end[0], end[2]]
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// Made-up arcs, good enough for testing the storage and the geometry.
    pub fn sample(short: usize, long: usize) -> Library {
        let mut rng = Rng::new(7);
        let mut arc = |reach: f32| -> Vec<Pose> {
            let (dir, dist, n) = (rng.range(0.0, 6.28), rng.range(reach * 0.2, reach), 60 + rng.below(40));
            (0..n)
                .map(|i| {
                    let t = i as f32 / (n - 1) as f32;
                    let mut s = Pose::flat(dist * t * dir.cos(), dist * t * dir.sin(), t * 3.0);
                    s.p[1] += 8.0 * t * (1.0 - t) * 4.0;
                    s
                })
                .collect()
        };
        let (s, l): (Vec<_>, Vec<_>) = ((0..short).map(|_| arc(10.0)).collect(), (0..long).map(|_| arc(90.0)).collect());
        Library::new(&s, &l, &[[l[0].clone(), l[1].clone()]])
    }

    #[test]
    fn packing_loses_nothing() {
        let lib = sample(50, 10);
        let bytes = lib.pack();
        assert_eq!(Library::unpack(&bytes).unwrap(), lib);
        for cut in [0, 3, 15, 40, bytes.len() / 2, bytes.len() - 1] {
            assert!(Library::unpack(&bytes[..cut]).is_err(), "cut at {cut}");
        }
    }

    #[test]
    fn placing_keeps_the_recorded_motion() {
        let lib = sample(5, 2);
        let mut path = vec![Pose::default(); F];
        for hop in 0..lib.count() as u32 {
            for k in 0..8 {
                let lay = Lay { hop, mirror: k > 3, angle: 0.4 + k as f32, x: 3.0, z: -2.0, at: 50 };
                lib.place(&lay, &mut path);
                assert_eq!(path[0], path[50]);
                for f in 1..lib.frames(hop) {
                    let step = |a: Pose, b: Pose| (0..3).map(|i| (a.p[i] - b.p[i]).powi(2)).sum::<f32>().sqrt();
                    let (now, was) = (step(path[50 + f], path[49 + f]), step(lib.frame(hop, f), lib.frame(hop, f - 1)));
                    assert!((now - was).abs() < 1e-3, "{now} {was}");
                    assert_eq!(path[50 + f].p[1], lib.frame(hop, f).p[1]);
                }
            }
        }
    }
}
