//! Everything that decides where the blocks go. Units: one block is 1 wide, y is up, 60 frames a second.
pub mod audit;
pub mod cube;
pub mod hops;
pub mod lookup;
pub mod physics;
pub mod planner;
pub mod rng;

pub use cube::Pose;

/// Frames in one throw (5 seconds).
pub const F: usize = 300;
/// The frame in which the ball reaches the table.
pub const HIT: usize = 48;
pub const BALL_R: f32 = 3.0;
pub const GRAVITY: f32 = 80.0;
/// The shock spreads this many blocks per frame: nearer blocks jump first.
pub const WAVE: f32 = 110.0 / 60.0;

/// Height of the ball's centre. It falls, touches the table at `HIT` and is pulled up again.
pub fn ball_y(frame: f32) -> f32 {
    let t = (frame - HIT as f32) / 60.0;
    if t < 0.0 { BALL_R - 80.0 * t } else { BALL_R + 58.0 * t + 20.0 * t * t }
}

/// A block lying flat on the table, on any of its sides.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Block {
    pub x: f32,
    pub z: f32,
    pub q: cube::Turn,
}

impl Block {
    pub fn new(x: f32, z: f32, yaw: f32, up: u8) -> Self {
        Block { x, z, q: cube::times(Pose::flat(x, z, yaw).q, cube::upright(up)) }
    }
    pub fn yaw(&self) -> f32 {
        Pose { p: [self.x, 0.5, self.z], q: self.q }.yaw()
    }
    /// The same place and edges, but as if it had never been rolled over. Every recording starts like this.
    pub fn pose(&self) -> Pose {
        Pose::flat(self.x, self.z, self.yaw())
    }
}

/// Where the ball lands.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hit {
    pub x: f32,
    pub z: f32,
}

impl Hit {
    /// The frame in which the shock reaches a block.
    pub fn reaches(&self, x: f32, z: f32) -> usize {
        HIT + ((x - self.x).hypot(z - self.z) / WAVE).round() as usize
    }
}

/// What the camera sees: its view-projection matrix, column by column.
#[derive(Clone, Copy, Debug)]
pub struct View(pub [f32; 16]);

impl View {
    /// Is a block at (x, z) in the picture, with a little margin?
    pub fn sees(&self, x: f32, z: f32) -> bool {
        let m = &self.0;
        let row = |r: usize| m[r] * x + m[r + 4] * 0.5 + m[r + 8] * z + m[r + 12];
        let w = row(3);
        w <= 0.0 || ((row(0) / w).abs() < 1.07 && (row(1) / w).abs() < 1.08)
    }
}
